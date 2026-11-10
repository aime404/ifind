"""Pydantic schemas for matches."""

from datetime import date, datetime
from uuid import UUID

from pydantic import BaseModel

from app.schemas.report import UserSummary


class ReportInMatchResponse(BaseModel):
    """Report representation inside a match with photo and author summary."""
    id: UUID
    user_id: UUID
    type: str
    name: str
    description: str
    category: str
    location: str
    event_date: date
    image_url: str | None = None
    image_public_id: str | None = None
    status: str
    moderation_state: str
    user: UserSummary | None = None

    model_config = {"from_attributes": True}


class MatchResponse(BaseModel):
    """Full match response showing side-by-side details, scores, and conversation ID."""
    id: UUID
    lost_report_id: UUID
    found_report_id: UUID
    score: float
    text_score: float
    status: str
    created_at: datetime
    updated_at: datetime
    conversation_id: UUID | None = None
    lost_report: ReportInMatchResponse | None = None
    found_report: ReportInMatchResponse | None = None

    model_config = {"from_attributes": True}


class MatchListResponse(BaseModel):
    """Paginated list of matches."""
    items: list[MatchResponse]
    total: int
    page: int
    limit: int
    total_pages: int


class MatchRejectRequest(BaseModel):
    """Optional reason when rejecting a match."""
    reason: str | None = None
