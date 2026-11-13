"""Pydantic schemas for the admin panel API."""

from __future__ import annotations

import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field


# ---------------------------------------------------------------------------
# Shared / simple
# ---------------------------------------------------------------------------

class UserSummary(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    email: str
    full_name: str
    role: str
    is_active: bool
    created_at: datetime


class ReportSummary(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    type: str
    name: str
    category: str
    status: str
    moderation_state: str
    user_id: uuid.UUID
    created_at: datetime
    updated_at: datetime


class ReportDetail(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    type: str
    name: str
    description: str
    category: str
    location: str
    event_date: datetime | None = None
    image_url: str | None = None
    status: str
    moderation_state: str
    user_id: uuid.UUID
    created_at: datetime
    updated_at: datetime
    user: UserSummary | None = None


class MatchSummary(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    lost_report_id: uuid.UUID
    found_report_id: uuid.UUID
    score: float
    text_score: float
    status: str
    created_at: datetime
    updated_at: datetime


class MatchDetail(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    score: float
    text_score: float
    status: str
    created_at: datetime
    updated_at: datetime
    lost_report: ReportDetail | None = None
    found_report: ReportDetail | None = None
    conversation_id: uuid.UUID | None = None


class AuditLogEntry(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    actor_id: uuid.UUID | None
    action: str
    entity_type: str
    entity_id: uuid.UUID
    reason: str | None
    before: dict | None
    after: dict | None
    created_at: datetime


# ---------------------------------------------------------------------------
# Paginated list responses
# ---------------------------------------------------------------------------

class PaginatedReports(BaseModel):
    items: list[ReportSummary]
    total: int
    page: int
    limit: int
    total_pages: int


class PaginatedMatches(BaseModel):
    items: list[MatchSummary]
    total: int
    page: int
    limit: int
    total_pages: int


class PaginatedUsers(BaseModel):
    items: list[UserSummary]
    total: int
    page: int
    limit: int
    total_pages: int


class PaginatedAuditLogs(BaseModel):
    items: list[AuditLogEntry]
    total: int
    page: int
    limit: int
    total_pages: int


# ---------------------------------------------------------------------------
# Request bodies
# ---------------------------------------------------------------------------

class ModerationRequest(BaseModel):
    state: str = Field(..., description="New moderation state: hidden | flagged | duplicate | visible")
    reason: str | None = None


class StatusChangeRequest(BaseModel):
    status: str = Field(..., description="New report status")
    reason: str = Field(..., min_length=1, description="REQUIRED reason for status change")


class MatchActionRequest(BaseModel):
    reason: str = Field(..., min_length=1, description="REQUIRED reason for confirm/reject")


class RoleChangeRequest(BaseModel):
    role: str = Field(..., description="New role: user | admin")
    reason: str | None = None


class DeactivateRequest(BaseModel):
    reason: str | None = None


# ---------------------------------------------------------------------------
# User detail with activity
# ---------------------------------------------------------------------------

class NotificationSummary(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    type: str
    title_key: str
    is_read: bool
    created_at: datetime


class AuditLogBrief(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    action: str
    entity_type: str
    entity_id: uuid.UUID
    created_at: datetime


class UserDetailResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    email: str
    full_name: str
    phone: str | None = None
    bio: str | None = None
    avatar_url: str | None = None
    role: str
    preferred_language: str
    is_active: bool
    email_verified: bool
    email_notifications_enabled: bool
    created_at: datetime
    # Activity (not from_attributes directly — built manually)
    recent_reports: list[ReportSummary] = []
    recent_notifications: list[NotificationSummary] = []
    recent_audit_actions: list[AuditLogBrief] = []


# ---------------------------------------------------------------------------
# Stats
# ---------------------------------------------------------------------------

class StatsResponse(BaseModel):
    total_users: int
    reports_by_type: dict[str, dict[str, int]]
    active_matches: int
    resolved_rate: float
    new_reports_last_7_days: int
    reports_per_day: list[dict]
    reports_by_category: dict[str, int]
    match_outcomes: dict[str, int]


# ---------------------------------------------------------------------------
# System info
# ---------------------------------------------------------------------------

class SystemInfoResponse(BaseModel):
    match_threshold: float
    notification_counts: dict[str, int]
    smtp_configured: bool
    cors_origins: list[str]
