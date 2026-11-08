"""Pydantic schemas for account, profile, and settings."""

from datetime import datetime
from typing import Any
from uuid import UUID

from pydantic import BaseModel, EmailStr, Field

from app.models.user import Language, ThemePreference, UserRole


class UserProfileResponse(BaseModel):
    """Complete user profile view."""
    id: UUID
    email: str
    full_name: str
    phone: str | None = None
    bio: str | None = None
    avatar_url: str | None = None
    role: str
    preferred_language: str
    theme_preference: str
    email_notifications_enabled: bool
    share_phone_with_matches: bool
    email_verified: bool
    is_active: bool
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


class ProfileUpdateRequest(BaseModel):
    """Update editable profile fields."""
    full_name: str | None = Field(default=None, min_length=1, max_length=150)
    phone: str | None = Field(default=None, max_length=30)
    bio: str | None = Field(default=None, max_length=200)


class SettingsUpdateRequest(BaseModel):
    """Update user preferences."""
    preferred_language: Language | None = None
    theme_preference: ThemePreference | None = None
    email_notifications_enabled: bool | None = None
    share_phone_with_matches: bool | None = None


class ChangePasswordRequest(BaseModel):
    """Change user password while authenticated."""
    current_password: str
    new_password: str = Field(min_length=8, max_length=128)


class PasswordChangeResponse(BaseModel):
    """Response returned upon password change including fresh session token."""
    detail: str = "PASSWORD_CHANGED"
    access_token: str
    token_type: str = "bearer"


class EmailChangeRequestCreate(BaseModel):
    """Request a change of email address."""
    new_email: EmailStr


class EmailChangeConfirmRequest(BaseModel):
    """Confirm new email address using 6-digit verification code."""
    code: str = Field(min_length=6, max_length=6)


class EmailChangeConfirmResponse(UserProfileResponse):
    """Response returned upon email confirmation including fresh session token."""
    access_token: str
    token_type: str = "bearer"


class ActivitySummaryResponse(BaseModel):
    """Activity metrics for the current user."""
    total_reports: int
    lost_reports: int
    found_reports: int
    active_reports: int
    resolved_reports: int
    total_matches: int
    pending_matches: int
    unread_notifications: int
    recent_activity: list[dict[str, Any]] = []


class DeleteAccountRequest(BaseModel):
    """Account deactivation request with optional feedback reason."""
    reason: str | None = Field(default=None, max_length=500)
