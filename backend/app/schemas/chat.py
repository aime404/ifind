"""Pydantic schemas for conversations and chat messages."""

from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, Field


class OtherUserSummary(BaseModel):
    """Summary of the other participant in a conversation.

    Phone number is exposed ONLY if the user enabled share_phone_with_matches.
    Email is never exposed.
    """
    id: UUID
    full_name: str
    avatar_url: str | None = None
    phone: str | None = None

    model_config = {"from_attributes": True}


class MessageCreate(BaseModel):
    """Payload for creating a new message."""
    body: str = Field(..., min_length=1, max_length=1000, description="Message content, max 1000 chars")


class MessageResponse(BaseModel):
    """Full representation of a chat message."""
    id: UUID
    conversation_id: UUID
    sender_id: UUID
    body: str
    read_at: datetime | None = None
    created_at: datetime
    is_mine: bool = False

    model_config = {"from_attributes": True}


class MessageListResponse(BaseModel):
    """Paginated list of messages in a conversation."""
    items: list[MessageResponse]
    total: int
    page: int
    limit: int
    total_pages: int


class ConversationResponse(BaseModel):
    """Conversation summary with counterpart info, last message, and unread count."""
    id: UUID
    match_id: UUID
    match_status: str
    is_closed: bool
    lost_report_id: UUID
    lost_report_name: str
    found_report_id: UUID
    found_report_name: str
    other_user: OtherUserSummary
    last_message: MessageResponse | None = None
    unread_count: int
    created_at: datetime

    model_config = {"from_attributes": True}


class ConversationListResponse(BaseModel):
    """Paginated list of conversations for current user."""
    items: list[ConversationResponse]
    total: int
    page: int
    limit: int
    total_pages: int


class MarkReadResponse(BaseModel):
    """Response when marking conversation messages as read."""
    marked_read: int
