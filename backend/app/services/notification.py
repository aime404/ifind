"""Notification service — create in-app notifications, list with unread count, and mark as read."""

import math
from typing import Any
from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.notification import Notification


async def create_notification(
    db: AsyncSession,
    *,
    user_id: UUID,
    type: str,
    title_key: str,
    payload: dict[str, Any] | None = None,
    email_sent: bool = False,
) -> Notification:
    """Create a new in-app notification record within the current transaction."""
    notif = Notification(
        user_id=user_id,
        type=type,
        title_key=title_key,
        payload=payload,
        is_read=False,
        email_sent=email_sent,
    )
    db.add(notif)
    return notif


async def list_user_notifications(
    db: AsyncSession,
    *,
    user_id: UUID,
    page: int = 1,
    limit: int = 20,
) -> tuple[list[Notification], int, int, int]:
    """Fetch paginated notifications and total unread count for a user.

    Returns (items, total_count, unread_count, total_pages).
    """
    page = max(1, page)
    limit = max(1, min(100, limit))
    offset = (page - 1) * limit

    # Count total
    count_stmt = select(func.count()).where(Notification.user_id == user_id)
    total_count = (await db.execute(count_stmt)).scalar() or 0

    # Count unread
    unread_stmt = select(func.count()).where(
        Notification.user_id == user_id,
        Notification.is_read.is_(False),
    )
    unread_count = (await db.execute(unread_stmt)).scalar() or 0
    total_pages = math.ceil(total_count / limit) if total_count > 0 else 0

    # Fetch items
    items_stmt = (
        select(Notification)
        .where(Notification.user_id == user_id)
        .order_by(Notification.created_at.desc())
        .offset(offset)
        .limit(limit)
    )
    items = list((await db.execute(items_stmt)).scalars().all())

    return items, total_count, unread_count, total_pages


async def mark_notification_as_read(
    db: AsyncSession,
    *,
    notification_id: UUID,
    user_id: UUID,
) -> Notification:
    """Mark a single notification as read if owned by the user."""
    stmt = select(Notification).where(
        Notification.id == notification_id,
        Notification.user_id == user_id,
    )
    notif = (await db.execute(stmt)).scalar_one_or_none()
    if not notif:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="NOTIFICATION_NOT_FOUND",
        )

    notif.is_read = True
    await db.commit()
    await db.refresh(notif)
    return notif


async def mark_all_notifications_as_read(
    db: AsyncSession,
    *,
    user_id: UUID,
) -> int:
    """Mark all unread notifications for a user as read."""
    stmt = (
        update(Notification)
        .where(
            Notification.user_id == user_id,
            Notification.is_read.is_(False),
        )
        .values(is_read=True)
    )
    result = await db.execute(stmt)
    await db.commit()
    return result.rowcount
