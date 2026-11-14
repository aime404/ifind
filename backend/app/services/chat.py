"""Chat service — conversations management, messaging history, and read receipts."""

import html
import math
from datetime import datetime, timezone
from typing import Any
from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy import func, or_, select, update
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.models.conversation import Conversation
from app.models.match import Match, MatchStatus
from app.models.message import Message
from app.models.report import Report, ReportStatus
from app.models.user import User, UserRole
from app.schemas.chat import (
    ConversationResponse,
    MessageResponse,
    OtherUserSummary,
)
from app.services.chat_manager import chat_manager
from app.services.notification import create_notification


def is_chat_closed(match: Match) -> bool:
    """Chat is closed if match is rejected or both lost and found reports are resolved."""
    if match.status == MatchStatus.REJECTED.value:
        return True
    if (
        match.lost_report.status == ReportStatus.RESOLVED.value
        and match.found_report.status == ReportStatus.RESOLVED.value
    ):
        return True
    return False


def _get_counterpart_summary(match: Match, current_user_id: UUID) -> tuple[User, OtherUserSummary]:
    """Extract counterpart User and sanitized OtherUserSummary (phone hidden unless opted-in)."""
    if current_user_id == match.lost_report.user_id:
        other = match.found_report.user
    else:
        other = match.lost_report.user

    phone = other.phone if other.share_phone_with_matches else None
    summary = OtherUserSummary(
        id=other.id,
        full_name=other.full_name,
        avatar_url=other.avatar_url,
        phone=phone,
    )
    return other, summary


async def get_conversation_model(
    db: AsyncSession,
    conversation_id: UUID,
    user: User,
) -> Conversation:
    """Retrieve Conversation and verify user is a participant or admin."""
    stmt = (
        select(Conversation)
        .options(
            selectinload(Conversation.match)
            .selectinload(Match.lost_report)
            .selectinload(Report.user),
            selectinload(Conversation.match)
            .selectinload(Match.found_report)
            .selectinload(Report.user),
        )
        .where(Conversation.id == conversation_id)
    )
    convo = (await db.execute(stmt)).scalar_one_or_none()
    if not convo:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="CONVERSATION_NOT_FOUND",
        )

    match = convo.match
    is_participant = user.id in (match.lost_report.user_id, match.found_report.user_id)
    is_admin = user.role == UserRole.ADMIN.value
    if not (is_participant or is_admin):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="PERMISSION_DENIED",
        )

    return convo


async def get_conversation_details(
    db: AsyncSession,
    conversation_id: UUID,
    user: User,
) -> ConversationResponse:
    """Fetch conversation details formatted for API response."""
    convo = await get_conversation_model(db, conversation_id, user)
    match = convo.match
    _, other_summary = _get_counterpart_summary(match, user.id)

    # Count unread messages
    unread_stmt = select(func.count()).where(
        Message.conversation_id == convo.id,
        Message.sender_id != user.id,
        Message.read_at.is_(None),
    )
    unread_count = (await db.execute(unread_stmt)).scalar() or 0

    # Get last message
    last_stmt = (
        select(Message)
        .where(Message.conversation_id == convo.id)
        .order_by(Message.created_at.desc())
        .limit(1)
    )
    last_msg = (await db.execute(last_stmt)).scalar_one_or_none()
    last_msg_resp = (
        MessageResponse(
            id=last_msg.id,
            conversation_id=last_msg.conversation_id,
            sender_id=last_msg.sender_id,
            body=last_msg.body,
            read_at=last_msg.read_at,
            created_at=last_msg.created_at,
            is_mine=(last_msg.sender_id == user.id),
        )
        if last_msg
        else None
    )

    return ConversationResponse(
        id=convo.id,
        match_id=match.id,
        match_status=match.status,
        is_closed=is_chat_closed(match),
        lost_report_id=match.lost_report_id,
        lost_report_name=match.lost_report.name,
        found_report_id=match.found_report_id,
        found_report_name=match.found_report.name,
        other_user=other_summary,
        last_message=last_msg_resp,
        unread_count=unread_count,
        created_at=convo.created_at,
    )


async def list_user_conversations(
    db: AsyncSession,
    *,
    user: User,
    page: int = 1,
    limit: int = 20,
) -> tuple[list[ConversationResponse], int, int]:
    """Fetch all conversations for the user with last message, unread count, and closed state."""
    page = max(1, page)
    limit = max(1, min(100, limit))

    # Fetch report IDs belonging to the user
    user_report_ids_stmt = select(Report.id).where(Report.user_id == user.id)
    user_report_ids = (await db.execute(user_report_ids_stmt)).scalars().all()
    if not user_report_ids:
        return [], 0, 0

    # All conversations where user is author of lost or found report
    stmt = (
        select(Conversation)
        .join(Conversation.match)
        .options(
            selectinload(Conversation.match)
            .selectinload(Match.lost_report)
            .selectinload(Report.user),
            selectinload(Conversation.match)
            .selectinload(Match.found_report)
            .selectinload(Report.user),
        )
        .where(
            or_(
                Match.lost_report_id.in_(user_report_ids),
                Match.found_report_id.in_(user_report_ids),
            )
        )
    )
    convos = list((await db.execute(stmt)).scalars().all())
    total_count = len(convos)
    total_pages = math.ceil(total_count / limit) if total_count > 0 else 0

    if not convos:
        return [], 0, 0

    results: list[tuple[datetime, ConversationResponse]] = []
    for c in convos:
        match = c.match
        _, other_summary = _get_counterpart_summary(match, user.id)

        unread_stmt = select(func.count()).where(
            Message.conversation_id == c.id,
            Message.sender_id != user.id,
            Message.read_at.is_(None),
        )
        unread_count = (await db.execute(unread_stmt)).scalar() or 0

        last_stmt = (
            select(Message)
            .where(Message.conversation_id == c.id)
            .order_by(Message.created_at.desc())
            .limit(1)
        )
        last_msg = (await db.execute(last_stmt)).scalar_one_or_none()
        last_msg_resp = (
            MessageResponse(
                id=last_msg.id,
                conversation_id=last_msg.conversation_id,
                sender_id=last_msg.sender_id,
                body=last_msg.body,
                read_at=last_msg.read_at,
                created_at=last_msg.created_at,
                is_mine=(last_msg.sender_id == user.id),
            )
            if last_msg
            else None
        )

        sort_time = last_msg.created_at if last_msg else c.created_at

        item = ConversationResponse(
            id=c.id,
            match_id=match.id,
            match_status=match.status,
            is_closed=is_chat_closed(match),
            lost_report_id=match.lost_report_id,
            lost_report_name=match.lost_report.name,
            found_report_id=match.found_report_id,
            found_report_name=match.found_report.name,
            other_user=other_summary,
            last_message=last_msg_resp,
            unread_count=unread_count,
            created_at=c.created_at,
        )
        results.append((sort_time, item))

    # Sort descending by latest activity
    results.sort(key=lambda x: x[0], reverse=True)

    offset = (page - 1) * limit
    paginated_items = [r[1] for r in results[offset : offset + limit]]

    return paginated_items, total_count, total_pages


async def get_conversation_messages(
    db: AsyncSession,
    conversation_id: UUID,
    user: User,
    page: int = 1,
    limit: int = 50,
) -> tuple[list[MessageResponse], int, int]:
    """Retrieve paginated message history for a conversation in chronological order."""
    await get_conversation_model(db, conversation_id, user)

    page = max(1, page)
    limit = max(1, min(100, limit))
    offset = (page - 1) * limit

    count_stmt = select(func.count()).where(Message.conversation_id == conversation_id)
    total_count = (await db.execute(count_stmt)).scalar() or 0
    total_pages = math.ceil(total_count / limit) if total_count > 0 else 0

    items_stmt = (
        select(Message)
        .where(Message.conversation_id == conversation_id)
        .order_by(Message.created_at.asc(), Message.id.asc())
        .offset(offset)
        .limit(limit)
    )
    messages = list((await db.execute(items_stmt)).scalars().all())

    items = [
        MessageResponse(
            id=m.id,
            conversation_id=m.conversation_id,
            sender_id=m.sender_id,
            body=m.body,
            read_at=m.read_at,
            created_at=m.created_at,
            is_mine=(m.sender_id == user.id),
        )
        for m in messages
    ]

    return items, total_count, total_pages


async def mark_conversation_read(
    db: AsyncSession,
    conversation_id: UUID,
    user: User,
) -> int:
    """Mark all unread incoming messages in a conversation as read."""
    await get_conversation_model(db, conversation_id, user)

    now = datetime.now(timezone.utc)
    stmt = (
        update(Message)
        .where(
            Message.conversation_id == conversation_id,
            Message.sender_id != user.id,
            Message.read_at.is_(None),
        )
        .values(read_at=now)
    )
    res = await db.execute(stmt)
    await db.commit()
    return res.rowcount


async def create_chat_message(
    db: AsyncSession,
    conversation_id: UUID,
    sender: User,
    body: str,
) -> tuple[Message, User, bool]:
    """Validate, sanitize, and persist a new message.

    Checks:
    - User is participant
    - Chat is not closed
    - Length between 1 and 1000
    - Dispatches in-app notification ONLY if recipient is not connected to WS
    Returns (created_message, recipient_user, is_recipient_connected_to_ws).
    """
    convo = await get_conversation_model(db, conversation_id, sender)
    match = convo.match

    if is_chat_closed(match):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="CHAT_CLOSED",
        )

    clean_body = body.strip() if body else ""
    if not clean_body:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="EMPTY_MESSAGE",
        )
    if len(clean_body) > 1000:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="MESSAGE_TOO_LONG",
        )

    # Sanitize content against XSS
    sanitized_body = html.escape(clean_body)

    # Recipient
    other_user, _ = _get_counterpart_summary(match, sender.id)

    msg = Message(
        conversation_id=conversation_id,
        sender_id=sender.id,
        body=sanitized_body,
    )
    db.add(msg)
    await db.flush()

    # Check recipient WebSocket connection status
    recipient_connected = chat_manager.is_user_connected_to_conversation(
        other_user.id, conversation_id
    )

    # Create in-app notification only if recipient is NOT active on WS
    if not recipient_connected:
        await create_notification(
            db,
            user_id=other_user.id,
            type="chat_message",
            title_key="notification.new_message",
            payload={
                "conversation_id": str(conversation_id),
                "message_id": str(msg.id),
                "sender_id": str(sender.id),
                "sender_name": sender.full_name,
            },
        )

    await db.commit()
    await db.refresh(msg)

    return msg, other_user, recipient_connected
