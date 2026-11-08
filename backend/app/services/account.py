"""Account and profile service — profile editing, avatar management, settings,
password change/reset, email verification, activity summary, and account deletion.
"""

import logging
import secrets
from datetime import datetime, timedelta, timezone
from typing import Any
from uuid import UUID

from fastapi import BackgroundTasks, HTTPException, UploadFile, status
from sqlalchemy import func, or_, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.audit_log import AuditLog
from app.models.email_change_request import EmailChangeRequest
from app.models.match import Match, MatchStatus
from app.models.notification import Notification
from app.models.password_reset_token import PasswordResetToken
from app.models.report import ModerationState, Report, ReportStatus, ReportType
from app.models.user import User, UserRole
from app.schemas.user import (
    ActivitySummaryResponse,
    ProfileUpdateRequest,
    SettingsUpdateRequest,
)
from app.security import create_access_token, hash_password, verify_password
from app.services.audit import write_audit_log
from app.services.cloudinary import delete_image, upload_image, validate_image_file
from app.services.email import (
    send_email_change_notice,
    send_email_change_verification,
    send_password_reset_email,
)

logger = logging.getLogger("ifind.account")


def _user_to_dict(user: User) -> dict[str, Any]:
    """Helper to convert user state to an audit log dictionary (never includes password_hash)."""
    return {
        "id": str(user.id),
        "email": user.email,
        "full_name": user.full_name,
        "phone": user.phone,
        "bio": user.bio,
        "avatar_url": user.avatar_url,
        "avatar_public_id": user.avatar_public_id,
        "role": user.role,
        "preferred_language": user.preferred_language,
        "theme_preference": user.theme_preference,
        "email_notifications_enabled": user.email_notifications_enabled,
        "share_phone_with_matches": user.share_phone_with_matches,
        "email_verified": user.email_verified,
        "token_version": user.token_version,
        "is_active": user.is_active,
        "deleted_at": user.deleted_at.isoformat() if user.deleted_at else None,
    }


def generate_6digit_code() -> str:
    """Generate a cryptographically secure 6-digit numeric verification code."""
    return f"{secrets.randbelow(900000) + 100000}"


def _to_utc(dt: datetime) -> datetime:
    """Ensure datetime has UTC timezone for reliable comparison across DB backends."""
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt


async def update_profile(
    db: AsyncSession,
    *,
    user: User,
    data: ProfileUpdateRequest,
) -> User:
    """Update user profile fields (name, phone, bio) and record audit log."""
    before_state = _user_to_dict(user)

    if data.full_name is not None:
        user.full_name = data.full_name.strip()
    if data.phone is not None:
        user.phone = data.phone.strip() if data.phone.strip() else None
    if data.bio is not None:
        user.bio = data.bio.strip() if data.bio.strip() else None

    after_state = _user_to_dict(user)

    await write_audit_log(
        db,
        actor_id=user.id,
        action="user.profile_updated",
        entity_type="user",
        entity_id=user.id,
        before=before_state,
        after=after_state,
    )
    await db.commit()
    await db.refresh(user)
    return user


async def update_avatar(
    db: AsyncSession,
    *,
    user: User,
    file: UploadFile,
) -> User:
    """Upload or replace user avatar photo via Cloudinary with magic byte validation."""
    file_bytes = await validate_image_file(file)

    # Delete previous avatar if present
    if user.avatar_public_id:
        delete_image(user.avatar_public_id)

    upload_result = upload_image(file_bytes, folder="ifind/avatars")

    before_state = _user_to_dict(user)
    user.avatar_url = upload_result["url"]
    user.avatar_public_id = upload_result["public_id"]
    after_state = _user_to_dict(user)

    await write_audit_log(
        db,
        actor_id=user.id,
        action="user.avatar_updated",
        entity_type="user",
        entity_id=user.id,
        before=before_state,
        after=after_state,
    )
    await db.commit()
    await db.refresh(user)
    return user


async def delete_avatar(
    db: AsyncSession,
    *,
    user: User,
) -> User:
    """Delete avatar image from Cloudinary and reset user avatar fields."""
    if user.avatar_public_id:
        delete_image(user.avatar_public_id)

    before_state = _user_to_dict(user)
    user.avatar_url = None
    user.avatar_public_id = None
    after_state = _user_to_dict(user)

    await write_audit_log(
        db,
        actor_id=user.id,
        action="user.avatar_deleted",
        entity_type="user",
        entity_id=user.id,
        before=before_state,
        after=after_state,
    )
    await db.commit()
    await db.refresh(user)
    return user


async def update_settings(
    db: AsyncSession,
    *,
    user: User,
    data: SettingsUpdateRequest,
) -> User:
    """Update language, theme, and notification preferences."""
    before_state = _user_to_dict(user)

    if data.preferred_language is not None:
        user.preferred_language = (
            data.preferred_language.value
            if hasattr(data.preferred_language, "value")
            else str(data.preferred_language)
        )
    if data.theme_preference is not None:
        user.theme_preference = (
            data.theme_preference.value
            if hasattr(data.theme_preference, "value")
            else str(data.theme_preference)
        )
    if data.email_notifications_enabled is not None:
        user.email_notifications_enabled = data.email_notifications_enabled
    if data.share_phone_with_matches is not None:
        user.share_phone_with_matches = data.share_phone_with_matches

    after_state = _user_to_dict(user)

    await write_audit_log(
        db,
        actor_id=user.id,
        action="user.settings_updated",
        entity_type="user",
        entity_id=user.id,
        before=before_state,
        after=after_state,
    )
    await db.commit()
    await db.refresh(user)
    return user


async def change_password(
    db: AsyncSession,
    *,
    user: User,
    current_password: str,
    new_password: str,
) -> str:
    """Change authenticated user password, increment token_version, and return fresh access token."""
    if not verify_password(current_password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="INVALID_CURRENT_PASSWORD",
        )

    if current_password == new_password:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="NEW_PASSWORD_MUST_BE_DIFFERENT",
        )

    user.password_hash = hash_password(new_password)
    user.token_version += 1

    await write_audit_log(
        db,
        actor_id=user.id,
        action="user.password_changed",
        entity_type="user",
        entity_id=user.id,
        before={"token_version": user.token_version - 1},
        after={"token_version": user.token_version},
    )
    await db.commit()
    await db.refresh(user)

    # Return fresh token for current session so user remains logged in
    return create_access_token(user.id, user.role, user.token_version)


async def request_email_change(
    db: AsyncSession,
    *,
    user: User,
    new_email: str,
    background_tasks: BackgroundTasks,
) -> None:
    """Initiate an email change request with a 6-digit verification code.

    Invalidates any earlier unused email-change requests for this user.
    """
    clean_new_email = new_email.strip().lower()

    if clean_new_email == user.email.lower():
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="EMAIL_SAME_AS_CURRENT",
        )

    # Check if target email is already taken by another active user
    stmt = select(User).where(
        func.lower(User.email) == clean_new_email,
        User.is_active.is_(True),
        User.id != user.id,
    )
    existing = (await db.execute(stmt)).scalar_one_or_none()
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="EMAIL_ALREADY_EXISTS",
        )

    # Invalidate any earlier unused email-change requests for this user
    await db.execute(
        update(EmailChangeRequest)
        .where(
            EmailChangeRequest.user_id == user.id,
            EmailChangeRequest.used_at.is_(None),
        )
        .values(used_at=datetime.now(timezone.utc))
    )

    code = generate_6digit_code()
    code_hash = hash_password(code)
    expires_at = datetime.now(timezone.utc) + timedelta(minutes=15)

    change_request = EmailChangeRequest(
        user_id=user.id,
        new_email=clean_new_email,
        code_hash=code_hash,
        expires_at=expires_at,
        attempts=0,
    )
    db.add(change_request)

    await write_audit_log(
        db,
        actor_id=user.id,
        action="user.email_change_requested",
        entity_type="user",
        entity_id=user.id,
        after={"requested_email": clean_new_email, "expires_at": expires_at.isoformat()},
    )
    await db.commit()

    # Dispatch verification email to new address and notice to existing address
    background_tasks.add_task(
        send_email_change_verification,
        clean_new_email,
        code,
        user.preferred_language,
    )
    background_tasks.add_task(
        send_email_change_notice,
        user.email,
        clean_new_email,
        user.preferred_language,
    )


async def confirm_email_change(
    db: AsyncSession,
    *,
    user: User,
    code: str,
) -> tuple[User, str]:
    """Verify 6-digit code, re-check email uniqueness, switch email, and return updated user with fresh token."""
    stmt = (
        select(EmailChangeRequest)
        .where(
            EmailChangeRequest.user_id == user.id,
            EmailChangeRequest.used_at.is_(None),
        )
        .order_by(EmailChangeRequest.created_at.desc())
        .limit(1)
    )
    req = (await db.execute(stmt)).scalar_one_or_none()

    if req is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="NO_ACTIVE_EMAIL_CHANGE_REQUEST",
        )

    now = datetime.now(timezone.utc)
    if _to_utc(req.expires_at) < now:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="CODE_EXPIRED",
        )

    if req.attempts >= 5:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="TOO_MANY_ATTEMPTS",
        )

    if not verify_password(code.strip(), req.code_hash):
        req.attempts += 1
        await db.commit()
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="INVALID_VERIFICATION_CODE",
        )

    # Re-check uniqueness of target email at confirmation time
    conflict_stmt = select(User).where(
        func.lower(User.email) == req.new_email.lower(),
        User.is_active.is_(True),
        User.id != user.id,
    )
    conflict = (await db.execute(conflict_stmt)).scalar_one_or_none()
    if conflict:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="EMAIL_ALREADY_EXISTS",
        )

    # Valid code: update user email and mark request used
    req.used_at = now
    before_state = _user_to_dict(user)
    user.email = req.new_email
    user.email_verified = True
    user.token_version += 1
    after_state = _user_to_dict(user)

    await write_audit_log(
        db,
        actor_id=user.id,
        action="user.email_changed",
        entity_type="user",
        entity_id=user.id,
        before=before_state,
        after=after_state,
    )
    await db.commit()
    await db.refresh(user)

    # Return fresh token for current session
    new_token = create_access_token(user.id, user.role, user.token_version)
    return user, new_token


async def request_password_reset(
    db: AsyncSession,
    *,
    email: str,
    background_tasks: BackgroundTasks,
) -> None:
    """Create 6-digit reset code for user if active and dispatch email.

    Invalidates any earlier unused reset tokens for this user.
    """
    clean_email = email.strip().lower()
    stmt = select(User).where(
        func.lower(User.email) == clean_email,
        User.is_active.is_(True),
    )
    user = (await db.execute(stmt)).scalar_one_or_none()

    if user:
        # Invalidate any earlier unused reset tokens for this user
        await db.execute(
            update(PasswordResetToken)
            .where(
                PasswordResetToken.user_id == user.id,
                PasswordResetToken.used_at.is_(None),
            )
            .values(used_at=datetime.now(timezone.utc))
        )

        code = generate_6digit_code()
        code_hash = hash_password(code)
        expires_at = datetime.now(timezone.utc) + timedelta(minutes=15)

        reset_token = PasswordResetToken(
            user_id=user.id,
            code_hash=code_hash,
            expires_at=expires_at,
            attempts=0,
        )
        db.add(reset_token)

        await write_audit_log(
            db,
            actor_id=user.id,
            action="user.password_reset_requested",
            entity_type="user",
            entity_id=user.id,
            after={"expires_at": expires_at.isoformat()},
        )
        await db.commit()

        background_tasks.add_task(
            send_password_reset_email,
            user.email,
            code,
            user.preferred_language,
        )


async def reset_password_with_code(
    db: AsyncSession,
    *,
    email: str,
    code: str,
    new_password: str,
) -> None:
    """Validate 6-digit code and update user password."""
    clean_email = email.strip().lower()
    user_stmt = select(User).where(
        func.lower(User.email) == clean_email,
        User.is_active.is_(True),
    )
    user = (await db.execute(user_stmt)).scalar_one_or_none()

    if not user:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="INVALID_OR_EXPIRED_CODE",
        )

    token_stmt = (
        select(PasswordResetToken)
        .where(
            PasswordResetToken.user_id == user.id,
            PasswordResetToken.used_at.is_(None),
        )
        .order_by(PasswordResetToken.created_at.desc())
        .limit(1)
    )
    token = (await db.execute(token_stmt)).scalar_one_or_none()

    if not token:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="INVALID_OR_EXPIRED_CODE",
        )

    now = datetime.now(timezone.utc)
    if _to_utc(token.expires_at) < now:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="CODE_EXPIRED",
        )

    if token.attempts >= 5:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="TOO_MANY_ATTEMPTS",
        )

    if not verify_password(code.strip(), token.code_hash):
        token.attempts += 1
        await db.commit()
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="INVALID_VERIFICATION_CODE",
        )

    # Valid code: update password and token version
    token.used_at = now
    user.password_hash = hash_password(new_password)
    user.token_version += 1

    await write_audit_log(
        db,
        actor_id=user.id,
        action="user.password_reset_completed",
        entity_type="user",
        entity_id=user.id,
    )
    await db.commit()


async def get_user_activity(
    db: AsyncSession,
    *,
    user: User,
) -> ActivitySummaryResponse:
    """Calculate activity metrics and fetch recent events for the user."""
    # 1. Report counts
    reports_stmt = select(
        func.count().label("total"),
        func.count().filter(Report.type == ReportType.LOST.value).label("lost"),
        func.count().filter(Report.type == ReportType.FOUND.value).label("found"),
        func.count().filter(Report.status != ReportStatus.RESOLVED.value).label("active"),
        func.count().filter(Report.status == ReportStatus.RESOLVED.value).label("resolved"),
    ).where(Report.user_id == user.id)
    rep_res = (await db.execute(reports_stmt)).one()

    # 2. Match counts
    # Fetch user report IDs
    user_report_ids_stmt = select(Report.id).where(Report.user_id == user.id)
    user_report_ids = (await db.execute(user_report_ids_stmt)).scalars().all()

    total_matches = 0
    pending_matches = 0
    if user_report_ids:
        matches_stmt = select(
            func.count().label("total_m"),
            func.count().filter(Match.status == MatchStatus.PENDING.value).label("pending_m"),
        ).where(
            or_(
                Match.lost_report_id.in_(user_report_ids),
                Match.found_report_id.in_(user_report_ids),
            )
        )
        match_res = (await db.execute(matches_stmt)).one()
        total_matches = match_res.total_m or 0
        pending_matches = match_res.pending_m or 0

    # 3. Unread notifications
    notif_stmt = select(func.count()).where(
        Notification.user_id == user.id,
        Notification.is_read.is_(False),
    )
    unread_notifications = (await db.execute(notif_stmt)).scalar() or 0

    # 4. Recent activity (from audit logs)
    audit_stmt = (
        select(AuditLog)
        .where(
            or_(
                AuditLog.actor_id == user.id,
                AuditLog.entity_id == user.id,
            )
        )
        .order_by(AuditLog.created_at.desc())
        .limit(10)
    )
    recent_logs = (await db.execute(audit_stmt)).scalars().all()
    recent_activity = [
        {
            "id": str(log.id),
            "action": log.action,
            "entity_type": log.entity_type,
            "entity_id": str(log.entity_id),
            "created_at": log.created_at.isoformat(),
        }
        for log in recent_logs
    ]

    return ActivitySummaryResponse(
        total_reports=rep_res.total or 0,
        lost_reports=rep_res.lost or 0,
        found_reports=rep_res.found or 0,
        active_reports=rep_res.active or 0,
        resolved_reports=rep_res.resolved or 0,
        total_matches=total_matches,
        pending_matches=pending_matches,
        unread_notifications=unread_notifications,
        recent_activity=recent_activity,
    )


async def delete_account(
    db: AsyncSession,
    *,
    user: User,
    reason: str | None = None,
) -> None:
    """Anonymize user, clean avatar, hide reports, reject pending matches, and mark deleted.

    Admins cannot delete their own account and the last active admin can never be deleted.
    """
    if user.role == UserRole.ADMIN.value:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="ADMINS_CANNOT_DELETE_OWN_ACCOUNT",
        )

    # Check if user is an admin to protect the last remaining admin
    admin_count_stmt = select(func.count()).where(
        User.role == UserRole.ADMIN.value,
        User.is_active.is_(True),
        User.deleted_at.is_(None),
    )
    count = (await db.execute(admin_count_stmt)).scalar() or 0
    if user.role == UserRole.ADMIN.value and count <= 1:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="CANNOT_REMOVE_LAST_ADMIN",
        )

    before_state = _user_to_dict(user)

    # 1. Clean Cloudinary avatar
    if user.avatar_public_id:
        delete_image(user.avatar_public_id)

    # 2. Anonymize user
    now = datetime.now(timezone.utc)
    user.full_name = "Deleted User"
    user.phone = None
    user.bio = None
    user.avatar_url = None
    user.avatar_public_id = None
    user.email = f"deleted_{user.id}_{int(now.timestamp())}@anonymized.local"
    user.is_active = False
    user.deleted_at = now
    user.token_version += 1

    # 3. Hide all user reports
    await db.execute(
        update(Report)
        .where(Report.user_id == user.id)
        .values(moderation_state=ModerationState.HIDDEN.value)
    )

    # 4. Reject pending matches involving user's reports
    user_report_ids_stmt = select(Report.id).where(Report.user_id == user.id)
    user_report_ids = (await db.execute(user_report_ids_stmt)).scalars().all()

    if user_report_ids:
        await db.execute(
            update(Match)
            .where(
                or_(
                    Match.lost_report_id.in_(user_report_ids),
                    Match.found_report_id.in_(user_report_ids),
                ),
                Match.status == MatchStatus.PENDING.value,
            )
            .values(status=MatchStatus.REJECTED.value)
        )

    # 5. Write audit log
    await write_audit_log(
        db,
        actor_id=user.id,
        action="user.account_deleted",
        entity_type="user",
        entity_id=user.id,
        reason=reason,
        before=before_state,
        after=_user_to_dict(user),
    )
    await db.commit()
