"""Chat router — REST endpoints for conversations & history and WebSocket endpoint for real-time chat."""

import asyncio
import logging
from datetime import datetime, timezone
from uuid import UUID

from fastapi import (
    APIRouter,
    Depends,
    HTTPException,
    Query,
    WebSocket,
    WebSocketDisconnect,
    status,
)
from jose import JWTError
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import async_session_factory, get_db
from app.dependencies import get_current_user
from app.models.user import User
from app.schemas.chat import (
    ConversationListResponse,
    ConversationResponse,
    MarkReadResponse,
    MessageListResponse,
)
from app.security import decode_access_token
from app.services import chat as chat_service
from app.services.auth import get_user_by_id
from app.services.chat_manager import chat_manager, chat_rate_limiter

logger = logging.getLogger("ifind.chat")

router = APIRouter(tags=["chat"])


# ───────────────────────────────── REST Endpoints ──────────────────────────────


@router.get(
    "/conversations",
    response_model=ConversationListResponse,
    summary="List conversations for authenticated user",
)
async def list_conversations(
    page: int = Query(default=1, ge=1),
    limit: int = Query(default=20, ge=1, le=100),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Retrieve all conversations for the user with latest message and unread count."""
    items, total, total_pages = await chat_service.list_user_conversations(
        db,
        user=current_user,
        page=page,
        limit=limit,
    )
    return ConversationListResponse(
        items=items,
        total=total,
        page=page,
        limit=limit,
        total_pages=total_pages,
    )


@router.get(
    "/conversations/{conversation_id}",
    response_model=ConversationResponse,
    summary="Get conversation details",
)
async def get_conversation(
    conversation_id: UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Retrieve details of a single conversation if user is a participant."""
    return await chat_service.get_conversation_details(
        db,
        conversation_id=conversation_id,
        user=current_user,
    )


@router.get(
    "/conversations/{conversation_id}/messages",
    response_model=MessageListResponse,
    summary="Get conversation message history",
)
async def get_messages(
    conversation_id: UUID,
    page: int = Query(default=1, ge=1),
    limit: int = Query(default=50, ge=1, le=100),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Retrieve paginated messages for a conversation in chronological order."""
    items, total, total_pages = await chat_service.get_conversation_messages(
        db,
        conversation_id=conversation_id,
        user=current_user,
        page=page,
        limit=limit,
    )
    return MessageListResponse(
        items=items,
        total=total,
        page=page,
        limit=limit,
        total_pages=total_pages,
    )


@router.post(
    "/conversations/{conversation_id}/read",
    response_model=MarkReadResponse,
    summary="Mark incoming messages in a conversation as read",
)
async def mark_messages_read(
    conversation_id: UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Mark all unread incoming messages in this conversation as read and notify counterpart."""
    marked = await chat_service.mark_conversation_read(
        db,
        conversation_id=conversation_id,
        user=current_user,
    )

    # If any messages were marked read, notify counterpart on WS
    if marked > 0:
        await chat_manager.broadcast_to_conversation(
            conversation_id,
            {
                "type": "read_receipt",
                "reader_id": str(current_user.id),
                "read_at": datetime.now(timezone.utc).isoformat(),
            },
            exclude_user_id=current_user.id,
        )

    return MarkReadResponse(marked_read=marked)


# ──────────────────────────────── WebSocket Endpoint ───────────────────────────


async def _authenticate_ws(
    websocket: WebSocket,
    token: str | None,
    db: AsyncSession,
) -> User | None:
    """Validate token for WebSocket handshake without logging token contents."""
    if not token:
        # Check Authorization header as fallback
        auth_header = websocket.headers.get("authorization")
        if auth_header and auth_header.lower().startswith("bearer "):
            token = auth_header.split(" ", 1)[1]

    if not token:
        return None

    try:
        payload = decode_access_token(token)
    except JWTError:
        return None

    user_id_str = payload.get("sub")
    token_version = payload.get("tv")
    if not user_id_str or token_version is None:
        return None

    try:
        user_id = UUID(user_id_str)
    except ValueError:
        return None

    user = await get_user_by_id(db, user_id)
    if not user or not user.is_active or user.deleted_at is not None:
        return None

    # Enforce token version validity
    if user.token_version != token_version:
        return None

    return user


@router.websocket("/ws/chat/{conversation_id}")
async def websocket_chat_endpoint(
    websocket: WebSocket,
    conversation_id: UUID,
):
    """Authenticated real-time WebSocket chat endpoint for match conversations.

    Expects the client to send `{"type": "auth", "token": "<jwt>"}` as the first
    message after connecting (never passed in the URL query string).
    """
    await websocket.accept()

    token: str | None = None
    auth_header = websocket.headers.get("authorization")
    if auth_header and auth_header.lower().startswith("bearer "):
        token = auth_header.split(" ", 1)[1]

    if not token:
        try:
            first_msg = await asyncio.wait_for(websocket.receive_json(), timeout=10.0)
        except (TimeoutError, WebSocketDisconnect, Exception):
            try:
                await websocket.close(code=status.WS_1008_POLICY_VIOLATION)
            except Exception:
                pass
            return

        if not isinstance(first_msg, dict) or first_msg.get("type") != "auth":
            await websocket.close(code=status.WS_1008_POLICY_VIOLATION)
            return

        raw_token = first_msg.get("token")
        if not isinstance(raw_token, str) or not raw_token.strip():
            await websocket.close(code=status.WS_1008_POLICY_VIOLATION)
            return
        token = raw_token.strip()

    async with async_session_factory() as db:
        user = await _authenticate_ws(websocket, token, db)
        if not user:
            # Reject invalid, expired, or outdated token
            await websocket.close(code=status.WS_1008_POLICY_VIOLATION)
            return

        # Verify participation
        try:
            await chat_service.get_conversation_model(db, conversation_id, user)
        except HTTPException:
            await websocket.close(code=status.WS_1008_POLICY_VIOLATION)
            return

    # Register already-accepted connection and acknowledge auth
    await chat_manager.connect(conversation_id, user.id, websocket, accept=False)
    await chat_manager.send_personal_message(
        {"type": "auth_ok", "user_id": str(user.id)}, websocket
    )

    try:
        while True:
            data = await websocket.receive_json()
            action_type = data.get("type", "message")

            if action_type == "ping":
                await chat_manager.send_personal_message({"type": "pong"}, websocket)
                continue

            if action_type == "read":
                async with async_session_factory() as db:
                    marked = await chat_service.mark_conversation_read(
                        db, conversation_id, user
                    )
                if marked > 0:
                    await chat_manager.broadcast_to_conversation(
                        conversation_id,
                        {
                            "type": "read_receipt",
                            "reader_id": str(user.id),
                            "read_at": datetime.now(timezone.utc).isoformat(),
                        },
                        exclude_user_id=user.id,
                    )
                continue

            if action_type == "message":
                # Rate limit check per-user
                if chat_rate_limiter.is_rate_limited(user.id):
                    await chat_manager.send_personal_message(
                        {
                            "type": "error",
                            "code": "RATE_LIMITED",
                            "detail": "Rate limit exceeded. Please wait a moment.",
                        },
                        websocket,
                    )
                    continue

                raw_body = data.get("body") or data.get("content") or ""
                async with async_session_factory() as db:
                    try:
                        msg, recipient, is_connected = await chat_service.create_chat_message(
                            db,
                            conversation_id=conversation_id,
                            sender=user,
                            body=raw_body,
                        )
                    except HTTPException as e:
                        await chat_manager.send_personal_message(
                            {
                                "type": "error",
                                "code": e.detail,
                                "detail": str(e.detail),
                            },
                            websocket,
                        )
                        continue

                # Broadcast new message event to all active conversation participants
                msg_payload = {
                    "type": "new_message",
                    "message": {
                        "id": str(msg.id),
                        "conversation_id": str(msg.conversation_id),
                        "sender_id": str(msg.sender_id),
                        "body": msg.body,
                        "read_at": msg.read_at.isoformat() if msg.read_at else None,
                        "created_at": msg.created_at.isoformat(),
                    },
                }
                await chat_manager.broadcast_to_conversation(
                    conversation_id, msg_payload
                )

    except WebSocketDisconnect:
        await chat_manager.disconnect(conversation_id, user.id)
    except Exception as e:
        logger.warning("WebSocket exception for user %s: %s", user.id, e)
        await chat_manager.disconnect(conversation_id, user.id)
