"""Pydantic schemas for reports."""

from datetime import date, datetime
from uuid import UUID

from pydantic import BaseModel, Field

from app.models.report import ModerationState, ReportCategory, ReportStatus, ReportType


class UserSummary(BaseModel):
    id: UUID
    full_name: str
    avatar_url: str | None = None

    model_config = {"from_attributes": True}


class ReportCreate(BaseModel):
    type: ReportType
    name: str = Field(min_length=1, max_length=200)
    description: str = Field(min_length=1)
    category: ReportCategory
    location: str = Field(min_length=1, max_length=300)
    event_date: date


class ReportUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=200)
    description: str | None = Field(default=None, min_length=1)
    category: ReportCategory | None = None
    location: str | None = Field(default=None, min_length=1, max_length=300)
    event_date: date | None = None
    status: ReportStatus | None = None
    remove_image: bool = False


class ReportResponse(BaseModel):
    id: UUID
    user_id: UUID
    type: str
    name: str
    description: str
    category: str
    location: str
    event_date: date
    image_url: str | None
    image_public_id: str | None
    status: str
    moderation_state: str
    created_at: datetime
    updated_at: datetime
    user: UserSummary | None = None

    model_config = {"from_attributes": True}


class ReportListResponse(BaseModel):
    items: list[ReportResponse]
    total: int
    page: int
    limit: int
    total_pages: int
