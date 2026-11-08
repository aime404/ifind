"""Account router — profile, avatar, settings, password, email change, activity, and deletion."""

from fastapi import APIRouter, BackgroundTasks, Depends, File, Request, UploadFile, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.dependencies import get_current_user
from app.limiter import limiter
from app.models.user import User
from app.schemas.auth import MessageResponse
from app.schemas.user import (
    ActivitySummaryResponse,
    ChangePasswordRequest,
    DeleteAccountRequest,
    EmailChangeConfirmRequest,
    EmailChangeConfirmResponse,
    EmailChangeRequestCreate,
    PasswordChangeResponse,
    ProfileUpdateRequest,
    SettingsUpdateRequest,
    UserProfileResponse,
)
from app.services.account import (
    change_password,
    confirm_email_change,
    delete_account,
    delete_avatar,
    get_user_activity,
    request_email_change,
    update_avatar,
    update_profile,
    update_settings,
)

router = APIRouter(prefix="/account", tags=["account"])


# ─── Profile ─────────────────────────────────────────────────────────────────

@router.get(
    "/profile",
    response_model=UserProfileResponse,
    summary="Get current user profile with timestamps",
)
async def get_profile(current_user: User = Depends(get_current_user)):
    """Return the full profile for the authenticated user."""
    return current_user


@router.patch(
    "/profile",
    response_model=UserProfileResponse,
    summary="Update profile fields (name, phone, bio)",
)
async def update_profile_endpoint(
    body: ProfileUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Update editable profile fields."""
    return await update_profile(db, user=current_user, data=body)


# ─── Avatar ──────────────────────────────────────────────────────────────────

@router.post(
    "/avatar",
    response_model=UserProfileResponse,
    summary="Upload or replace avatar photo",
)
async def upload_avatar_endpoint(
    file: UploadFile = File(...),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Upload or replace avatar (JPEG/PNG/WebP, max 5 MB)."""
    return await update_avatar(db, user=current_user, file=file)


@router.delete(
    "/avatar",
    response_model=UserProfileResponse,
    summary="Delete avatar photo",
)
async def delete_avatar_endpoint(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Remove avatar and delete from Cloudinary."""
    return await delete_avatar(db, user=current_user)


# ─── Settings ────────────────────────────────────────────────────────────────

@router.patch(
    "/settings",
    response_model=UserProfileResponse,
    summary="Update user preferences (language, theme, notifications)",
)
async def update_settings_endpoint(
    body: SettingsUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Update language, theme, email notification, and phone-sharing preferences."""
    return await update_settings(db, user=current_user, data=body)


# ─── Password ────────────────────────────────────────────────────────────────

@router.post(
    "/change-password",
    response_model=PasswordChangeResponse,
    summary="Change password (requires current password; returns fresh session token)",
)
async def change_password_endpoint(
    body: ChangePasswordRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Change password, invalidate other sessions, and return a fresh token for the current session."""
    new_token = await change_password(
        db,
        user=current_user,
        current_password=body.current_password,
        new_password=body.new_password,
    )
    return PasswordChangeResponse(detail="PASSWORD_CHANGED", access_token=new_token)


# ─── Email Change ────────────────────────────────────────────────────────────

@router.post(
    "/change-email",
    response_model=MessageResponse,
    summary="Request email address change (sends verification code to new address)",
)
async def request_email_change_endpoint(
    body: EmailChangeRequestCreate,
    background_tasks: BackgroundTasks,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Initiate email change; sends 6-digit code to the new address and a notice to the old one."""
    await request_email_change(
        db,
        user=current_user,
        new_email=body.new_email,
        background_tasks=background_tasks,
    )
    return MessageResponse(detail="EMAIL_CHANGE_CODE_SENT")


@router.post(
    "/confirm-email-change",
    response_model=EmailChangeConfirmResponse,
    summary="Confirm email change with 6-digit verification code (returns fresh session token)",
)
@limiter.limit("5/minute")
async def confirm_email_change_endpoint(
    request: Request,
    body: EmailChangeConfirmRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Verify code, switch email address, and return fresh token for current session."""
    user, new_token = await confirm_email_change(db, user=current_user, code=body.code)
    user_dict = UserProfileResponse.model_validate(user).model_dump()
    return EmailChangeConfirmResponse(**user_dict, access_token=new_token)
    """Verify code, switch email address, and invalidate existing tokens."""
    return await confirm_email_change(db, user=current_user, code=body.code)


# ─── Activity ────────────────────────────────────────────────────────────────

@router.get(
    "/activity",
    response_model=ActivitySummaryResponse,
    summary="Get activity summary and metrics",
)
async def get_activity_endpoint(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Return report counts, match stats, unread notifications, and recent activity."""
    return await get_user_activity(db, user=current_user)


# ─── Account Deletion ───────────────────────────────────────────────────────

@router.post(
    "/delete",
    response_model=MessageResponse,
    summary="Delete (deactivate and anonymize) account",
)
async def delete_account_endpoint(
    body: DeleteAccountRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Anonymize user data, hide reports, reject pending matches, and deactivate account."""
    await delete_account(db, user=current_user, reason=body.reason)
    return MessageResponse(detail="ACCOUNT_DELETED")
