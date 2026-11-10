"""Pydantic schemas for in-app notifications."""

from datetime import datetime
from typing import Any
from uuid import UUID

from pydantic import BaseModel


class NotificationResponse(BaseModel):
    """In-app notification representation."""
    id: UUID
    user_id: UUID
    type: str
    title_key: str
    payload: dict[str, Any] | None = None
    is_read: bool
    email_sent: bool
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


class NotificationListResponse(BaseModel):
    """Paginated notifications with total and unread count."""
    items: list[NotificationResponse]
    total: int
    unread_count: int
    page: int
    limit: int
    total_pages: int
