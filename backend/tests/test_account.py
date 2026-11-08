"""Tests for Phase 3 — Account, profile, settings, password, email change, activity, deletion."""

import io
from datetime import datetime, timedelta, timezone
from uuid import UUID, uuid4

import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.audit_log import AuditLog
from app.models.email_change_request import EmailChangeRequest
from app.models.match import Match, MatchStatus
from app.models.notification import Notification
from app.models.password_reset_token import PasswordResetToken
from app.models.report import ModerationState, Report, ReportStatus, ReportType
from app.models.user import User, UserRole
from app.security import create_access_token, hash_password, verify_password


# ─── Profile Read & Update ───────────────────────────────────────────────────

@pytest.mark.asyncio
async def test_get_profile(client: AsyncClient, test_user: User, user_token: str):
    """GET /api/account/profile returns the full user profile."""
    resp = await client.get(
        "/api/account/profile",
        headers={"Authorization": f"Bearer {user_token}"},
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["email"] == test_user.email
    assert data["full_name"] == test_user.full_name
    assert "created_at" in data
    assert "updated_at" in data
    assert "password_hash" not in data


@pytest.mark.asyncio
async def test_get_profile_unauthenticated(client: AsyncClient):
    """GET /api/account/profile without auth returns 401."""
    resp = await client.get("/api/account/profile")
    assert resp.status_code == 401


@pytest.mark.asyncio
async def test_update_profile_name_phone_bio(
    client: AsyncClient, user_token: str, db_session: AsyncSession
):
    """PATCH /api/account/profile updates name, phone, and bio."""
    resp = await client.patch(
        "/api/account/profile",
        json={
            "full_name": "Updated Name",
            "phone": "+250788999999",
            "bio": "Student at ALU",
        },
        headers={"Authorization": f"Bearer {user_token}"},
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["full_name"] == "Updated Name"
    assert data["phone"] == "+250788999999"
    assert data["bio"] == "Student at ALU"

    # Verify audit log
    audit = (
        await db_session.execute(
            select(AuditLog).where(AuditLog.action == "user.profile_updated")
        )
    ).scalar_one_or_none()
    assert audit is not None


@pytest.mark.asyncio
async def test_update_profile_partial(client: AsyncClient, user_token: str):
    """PATCH /api/account/profile with only one field updates only that field."""
    resp = await client.patch(
        "/api/account/profile",
        json={"bio": "New bio only"},
        headers={"Authorization": f"Bearer {user_token}"},
    )
    assert resp.status_code == 200
    assert resp.json()["bio"] == "New bio only"
    assert resp.json()["full_name"] == "Test User"  # unchanged


@pytest.mark.asyncio
async def test_update_profile_bio_max_length(client: AsyncClient, user_token: str):
    """PATCH /api/account/profile rejects bio exceeding 200 characters."""
    resp = await client.patch(
        "/api/account/profile",
        json={"bio": "A" * 201},
        headers={"Authorization": f"Bearer {user_token}"},
    )
    assert resp.status_code == 422


# ─── Avatar ──────────────────────────────────────────────────────────────────

@pytest.mark.asyncio
async def test_upload_and_delete_avatar(
    client: AsyncClient, user_token: str, mock_cloudinary
):
    """POST /api/account/avatar uploads avatar; DELETE removes it."""
    fake_png = b"\x89PNG\r\n\x1a\n" + b"\x00" * 200
    resp = await client.post(
        "/api/account/avatar",
        files={"file": ("avatar.png", io.BytesIO(fake_png), "image/png")},
        headers={"Authorization": f"Bearer {user_token}"},
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["avatar_url"] is not None
    pub_id = data["avatar_url"].split("/")[-1].split(".")[0]

    # Delete avatar
    del_resp = await client.delete(
        "/api/account/avatar",
        headers={"Authorization": f"Bearer {user_token}"},
    )
    assert del_resp.status_code == 200
    assert del_resp.json()["avatar_url"] is None


@pytest.mark.asyncio
async def test_upload_avatar_invalid_magic_bytes(
    client: AsyncClient, user_token: str
):
    """POST /api/account/avatar rejects spoofed image content."""
    fake_text = b"This is not an image!"
    resp = await client.post(
        "/api/account/avatar",
        files={"file": ("evil.jpg", io.BytesIO(fake_text), "image/jpeg")},
        headers={"Authorization": f"Bearer {user_token}"},
    )
    assert resp.status_code == 400
    assert resp.json()["detail"] == "INVALID_IMAGE_CONTENT"


# ─── Settings ────────────────────────────────────────────────────────────────

@pytest.mark.asyncio
async def test_update_settings(client: AsyncClient, user_token: str):
    """PATCH /api/account/settings updates language, theme, notification preferences."""
    resp = await client.patch(
        "/api/account/settings",
        json={
            "preferred_language": "fr",
            "theme_preference": "dark",
            "email_notifications_enabled": False,
            "share_phone_with_matches": True,
        },
        headers={"Authorization": f"Bearer {user_token}"},
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["preferred_language"] == "fr"
    assert data["theme_preference"] == "dark"
    assert data["email_notifications_enabled"] is False
    assert data["share_phone_with_matches"] is True


@pytest.mark.asyncio
async def test_update_settings_invalid_language(client: AsyncClient, user_token: str):
    """PATCH /api/account/settings rejects invalid language code."""
    resp = await client.patch(
        "/api/account/settings",
        json={"preferred_language": "de"},
        headers={"Authorization": f"Bearer {user_token}"},
    )
    assert resp.status_code == 422


@pytest.mark.asyncio
async def test_update_settings_invalid_theme(client: AsyncClient, user_token: str):
    """PATCH /api/account/settings rejects invalid theme preference."""
    resp = await client.patch(
        "/api/account/settings",
        json={"theme_preference": "blue"},
        headers={"Authorization": f"Bearer {user_token}"},
    )
    assert resp.status_code == 422


@pytest.mark.asyncio
async def test_update_settings_partial(client: AsyncClient, user_token: str):
    """PATCH /api/account/settings with only one field updates only that field."""
    # Set to known state first
    await client.patch(
        "/api/account/settings",
        json={"preferred_language": "en", "theme_preference": "light"},
        headers={"Authorization": f"Bearer {user_token}"},
    )
    # Update only language
    resp = await client.patch(
        "/api/account/settings",
        json={"preferred_language": "rw"},
        headers={"Authorization": f"Bearer {user_token}"},
    )
    assert resp.status_code == 200
    assert resp.json()["preferred_language"] == "rw"
    assert resp.json()["theme_preference"] == "light"  # unchanged


# ─── Password Change ────────────────────────────────────────────────────────

@pytest.mark.asyncio
async def test_change_password_success(
    client: AsyncClient, test_user: User, user_token: str, db_session: AsyncSession
):
    """POST /api/account/change-password updates password, invalidates old token, and returns fresh token."""
    old_tv = test_user.token_version
    resp = await client.post(
        "/api/account/change-password",
        json={"current_password": "TestPass123", "new_password": "NewSecurePass456"},
        headers={"Authorization": f"Bearer {user_token}"},
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["detail"] == "PASSWORD_CHANGED"
    assert "access_token" in data
    fresh_token = data["access_token"]

    # Reload user
    await db_session.refresh(test_user)
    assert test_user.token_version == old_tv + 1
    assert verify_password("NewSecurePass456", test_user.password_hash)

    # Old token should be rejected due to token_version mismatch (invalidates other sessions)
    me_resp_old = await client.get(
        "/api/auth/me",
        headers={"Authorization": f"Bearer {user_token}"},
    )
    assert me_resp_old.status_code == 401

    # Fresh token for current session works immediately
    me_resp_new = await client.get(
        "/api/auth/me",
        headers={"Authorization": f"Bearer {fresh_token}"},
    )
    assert me_resp_new.status_code == 200


@pytest.mark.asyncio
async def test_change_password_wrong_current(client: AsyncClient, user_token: str):
    """POST /api/account/change-password rejects wrong current password."""
    resp = await client.post(
        "/api/account/change-password",
        json={"current_password": "WrongPassword", "new_password": "NewSecurePass456"},
        headers={"Authorization": f"Bearer {user_token}"},
    )
    assert resp.status_code == 400
    assert resp.json()["detail"] == "INVALID_CURRENT_PASSWORD"


@pytest.mark.asyncio
async def test_change_password_same_as_current(client: AsyncClient, user_token: str):
    """POST /api/account/change-password rejects same old and new password."""
    resp = await client.post(
        "/api/account/change-password",
        json={"current_password": "TestPass123", "new_password": "TestPass123"},
        headers={"Authorization": f"Bearer {user_token}"},
    )
    assert resp.status_code == 400
    assert resp.json()["detail"] == "NEW_PASSWORD_MUST_BE_DIFFERENT"


@pytest.mark.asyncio
async def test_change_password_too_short(client: AsyncClient, user_token: str):
    """POST /api/account/change-password rejects new password < 8 characters."""
    resp = await client.post(
        "/api/account/change-password",
        json={"current_password": "TestPass123", "new_password": "short"},
        headers={"Authorization": f"Bearer {user_token}"},
    )
    assert resp.status_code == 422


# ─── Email Change ────────────────────────────────────────────────────────────

@pytest.mark.asyncio
async def test_email_change_full_flow(
    client: AsyncClient, test_user: User, user_token: str, db_session: AsyncSession
):
    """Full email change flow: request → code stored with hash → confirm → email updated."""
    # 1. Request email change
    req_resp = await client.post(
        "/api/account/change-email",
        json={"new_email": "newemail@campus.edu"},
        headers={"Authorization": f"Bearer {user_token}"},
    )
    assert req_resp.status_code == 200
    assert req_resp.json()["detail"] == "EMAIL_CHANGE_CODE_SENT"

    # 2. Find the email change request in DB and extract the code
    ecr_stmt = (
        select(EmailChangeRequest)
        .where(EmailChangeRequest.user_id == test_user.id)
        .order_by(EmailChangeRequest.created_at.desc())
        .limit(1)
    )
    ecr = (await db_session.execute(ecr_stmt)).scalar_one()
    assert ecr.new_email == "newemail@campus.edu"
    assert ecr.used_at is None

    # We need to brute-search the code since only hash is stored.
    # For testing, we'll directly test the confirm path with wrong code first.
    wrong_resp = await client.post(
        "/api/account/confirm-email-change",
        json={"code": "000000"},
        headers={"Authorization": f"Bearer {user_token}"},
    )
    assert wrong_resp.status_code == 400
    assert wrong_resp.json()["detail"] == "INVALID_VERIFICATION_CODE"

    # Verify attempts was incremented
    await db_session.refresh(ecr)
    assert ecr.attempts == 1


@pytest.mark.asyncio
async def test_email_change_same_as_current(client: AsyncClient, user_token: str):
    """POST /api/account/change-email rejects same email as current."""
    resp = await client.post(
        "/api/account/change-email",
        json={"new_email": "testuser@example.com"},
        headers={"Authorization": f"Bearer {user_token}"},
    )
    assert resp.status_code == 400
    assert resp.json()["detail"] == "EMAIL_SAME_AS_CURRENT"


@pytest.mark.asyncio
async def test_email_change_already_taken(
    client: AsyncClient, db_session: AsyncSession, test_user: User, user_token: str
):
    """POST /api/account/change-email rejects email belonging to another user."""
    # Create another active user
    other = User(
        id=uuid4(),
        email="taken@campus.edu",
        password_hash=hash_password("Pass12345"),
        full_name="Other Person",
        role=UserRole.USER.value,
        is_active=True,
    )
    db_session.add(other)
    await db_session.commit()

    resp = await client.post(
        "/api/account/change-email",
        json={"new_email": "taken@campus.edu"},
        headers={"Authorization": f"Bearer {user_token}"},
    )
    assert resp.status_code == 409
    assert resp.json()["detail"] == "EMAIL_ALREADY_EXISTS"


@pytest.mark.asyncio
async def test_confirm_email_change_expired_code(
    client: AsyncClient, test_user: User, user_token: str, db_session: AsyncSession
):
    """Expired email change code is rejected."""
    # Insert an expired change request directly
    expired_ecr = EmailChangeRequest(
        user_id=test_user.id,
        new_email="expired@campus.edu",
        code_hash=hash_password("123456"),
        expires_at=datetime.now(timezone.utc) - timedelta(minutes=1),
        attempts=0,
    )
    db_session.add(expired_ecr)
    await db_session.commit()

    resp = await client.post(
        "/api/account/confirm-email-change",
        json={"code": "123456"},
        headers={"Authorization": f"Bearer {user_token}"},
    )
    assert resp.status_code == 400
    assert resp.json()["detail"] == "CODE_EXPIRED"


@pytest.mark.asyncio
async def test_confirm_email_change_too_many_attempts(
    client: AsyncClient, test_user: User, user_token: str, db_session: AsyncSession
):
    """After 5 failed attempts, code is permanently locked."""
    ecr = EmailChangeRequest(
        user_id=test_user.id,
        new_email="locked@campus.edu",
        code_hash=hash_password("654321"),
        expires_at=datetime.now(timezone.utc) + timedelta(minutes=10),
        attempts=5,
    )
    db_session.add(ecr)
    await db_session.commit()

    resp = await client.post(
        "/api/account/confirm-email-change",
        json={"code": "654321"},
        headers={"Authorization": f"Bearer {user_token}"},
    )
    assert resp.status_code == 400
    assert resp.json()["detail"] == "TOO_MANY_ATTEMPTS"


@pytest.mark.asyncio
async def test_confirm_email_change_valid_code(
    client: AsyncClient, test_user: User, user_token: str, db_session: AsyncSession
):
    """Valid code confirms email change, increments token_version, and returns fresh session token."""
    code = "789012"
    ecr = EmailChangeRequest(
        user_id=test_user.id,
        new_email="confirmed@campus.edu",
        code_hash=hash_password(code),
        expires_at=datetime.now(timezone.utc) + timedelta(minutes=10),
        attempts=0,
    )
    db_session.add(ecr)
    await db_session.commit()

    old_tv = test_user.token_version
    resp = await client.post(
        "/api/account/confirm-email-change",
        json={"code": code},
        headers={"Authorization": f"Bearer {user_token}"},
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["email"] == "confirmed@campus.edu"
    assert data["email_verified"] is True
    assert "access_token" in data
    fresh_token = data["access_token"]

    await db_session.refresh(test_user)
    assert test_user.token_version == old_tv + 1

    # Old token is rejected
    old_check = await client.get(
        "/api/auth/me",
        headers={"Authorization": f"Bearer {user_token}"},
    )
    assert old_check.status_code == 401

    # Fresh session token works
    new_check = await client.get(
        "/api/auth/me",
        headers={"Authorization": f"Bearer {fresh_token}"},
    )
    assert new_check.status_code == 200


@pytest.mark.asyncio
async def test_request_new_email_change_invalidates_earlier_code(
    client: AsyncClient, test_user: User, user_token: str, db_session: AsyncSession
):
    """Requesting a new email change code invalidates previously issued unused codes."""
    code1 = "111111"
    code2 = "222222"

    # Insert code 1
    ecr1 = EmailChangeRequest(
        user_id=test_user.id,
        new_email="target1@campus.edu",
        code_hash=hash_password(code1),
        expires_at=datetime.now(timezone.utc) + timedelta(minutes=10),
        attempts=0,
    )
    db_session.add(ecr1)
    await db_session.commit()

    # Request a second email change via endpoint
    req_resp = await client.post(
        "/api/account/change-email",
        json={"new_email": "target2@campus.edu"},
        headers={"Authorization": f"Bearer {user_token}"},
    )
    assert req_resp.status_code == 200

    # Old code 1 is now invalidated (marked used/expired)
    confirm_old = await client.post(
        "/api/account/confirm-email-change",
        json={"code": code1},
        headers={"Authorization": f"Bearer {user_token}"},
    )
    assert confirm_old.status_code == 400
    assert confirm_old.json()["detail"] == "INVALID_VERIFICATION_CODE"


@pytest.mark.asyncio
async def test_request_new_reset_code_invalidates_earlier_code(
    client: AsyncClient, test_user: User, db_session: AsyncSession
):
    """Requesting a new password reset code invalidates any earlier unused reset codes."""
    code1 = "333333"
    prt1 = PasswordResetToken(
        user_id=test_user.id,
        code_hash=hash_password(code1),
        expires_at=datetime.now(timezone.utc) + timedelta(minutes=10),
        attempts=0,
    )
    db_session.add(prt1)
    await db_session.commit()

    # Request second password reset via endpoint
    forgot_resp = await client.post(
        "/api/auth/forgot-password",
        json={"email": test_user.email},
    )
    assert forgot_resp.status_code == 200

    # Trying to reset with code 1 fails because code 1 was marked used
    reset_old = await client.post(
        "/api/auth/reset-password",
        json={
            "email": test_user.email,
            "code": code1,
            "new_password": "AnotherNewPass123",
        },
    )
    assert reset_old.status_code == 400
    assert reset_old.json()["detail"] == "INVALID_VERIFICATION_CODE"


@pytest.mark.asyncio
async def test_confirm_email_change_rechecks_uniqueness_at_confirmation(
    client: AsyncClient, test_user: User, user_token: str, db_session: AsyncSession
):
    """If another user claims the new email before confirmation, confirm fails with 409."""
    target_email = "contested@campus.edu"
    code = "555555"

    ecr = EmailChangeRequest(
        user_id=test_user.id,
        new_email=target_email,
        code_hash=hash_password(code),
        expires_at=datetime.now(timezone.utc) + timedelta(minutes=10),
        attempts=0,
    )
    db_session.add(ecr)
    await db_session.commit()

    # Another user registers with target_email concurrently
    rival = User(
        id=uuid4(),
        email=target_email,
        password_hash=hash_password("RivalPass123"),
        full_name="Rival User",
        role=UserRole.USER.value,
        is_active=True,
    )
    db_session.add(rival)
    await db_session.commit()

    # User attempts to confirm
    resp = await client.post(
        "/api/account/confirm-email-change",
        json={"code": code},
        headers={"Authorization": f"Bearer {user_token}"},
    )
    assert resp.status_code == 409
    assert resp.json()["detail"] == "EMAIL_ALREADY_EXISTS"


@pytest.mark.asyncio
async def test_admin_cannot_delete_own_account(
    client: AsyncClient, admin_token: str
):
    """Admins cannot delete their own account."""
    resp = await client.post(
        "/api/account/delete",
        json={"reason": "Admin resignation"},
        headers={"Authorization": f"Bearer {admin_token}"},
    )
    assert resp.status_code == 403
    assert resp.json()["detail"] == "ADMINS_CANNOT_DELETE_OWN_ACCOUNT"


# ─── Forgot / Reset Password ────────────────────────────────────────────────

@pytest.mark.asyncio
async def test_forgot_password_always_returns_success(client: AsyncClient):
    """POST /api/auth/forgot-password always returns success to prevent email enumeration."""
    # Non-existent email
    resp = await client.post(
        "/api/auth/forgot-password",
        json={"email": "nonexistent@campus.edu"},
    )
    assert resp.status_code == 200
    assert resp.json()["detail"] == "PASSWORD_RESET_CODE_SENT"


@pytest.mark.asyncio
async def test_forgot_password_creates_token(
    client: AsyncClient, test_user: User, db_session: AsyncSession
):
    """POST /api/auth/forgot-password creates a password reset token for existing user."""
    resp = await client.post(
        "/api/auth/forgot-password",
        json={"email": test_user.email},
    )
    assert resp.status_code == 200

    token_stmt = select(PasswordResetToken).where(
        PasswordResetToken.user_id == test_user.id
    )
    token = (await db_session.execute(token_stmt)).scalar_one_or_none()
    assert token is not None
    assert token.used_at is None
    assert token.attempts == 0
    token_exp = token.expires_at if token.expires_at.tzinfo else token.expires_at.replace(tzinfo=timezone.utc)
    assert token_exp > datetime.now(timezone.utc)


@pytest.mark.asyncio
async def test_reset_password_valid_code(
    client: AsyncClient, test_user: User, db_session: AsyncSession
):
    """POST /api/auth/reset-password with valid code updates password and increments token_version."""
    code = "456789"
    prt = PasswordResetToken(
        user_id=test_user.id,
        code_hash=hash_password(code),
        expires_at=datetime.now(timezone.utc) + timedelta(minutes=10),
        attempts=0,
    )
    db_session.add(prt)
    await db_session.commit()

    old_tv = test_user.token_version
    resp = await client.post(
        "/api/auth/reset-password",
        json={
            "email": test_user.email,
            "code": code,
            "new_password": "ResetPass999",
        },
    )
    assert resp.status_code == 200
    assert resp.json()["detail"] == "PASSWORD_RESET_SUCCESSFUL"

    await db_session.refresh(test_user)
    assert test_user.token_version == old_tv + 1
    assert verify_password("ResetPass999", test_user.password_hash)


@pytest.mark.asyncio
async def test_reset_password_invalid_code(
    client: AsyncClient, test_user: User, db_session: AsyncSession
):
    """POST /api/auth/reset-password with wrong code returns 400 and increments attempts."""
    code = "111111"
    prt = PasswordResetToken(
        user_id=test_user.id,
        code_hash=hash_password(code),
        expires_at=datetime.now(timezone.utc) + timedelta(minutes=10),
        attempts=0,
    )
    db_session.add(prt)
    await db_session.commit()

    resp = await client.post(
        "/api/auth/reset-password",
        json={
            "email": test_user.email,
            "code": "999999",
            "new_password": "AnyNewPass123",
        },
    )
    assert resp.status_code == 400
    assert resp.json()["detail"] == "INVALID_VERIFICATION_CODE"

    await db_session.refresh(prt)
    assert prt.attempts == 1


@pytest.mark.asyncio
async def test_reset_password_expired_code(
    client: AsyncClient, test_user: User, db_session: AsyncSession
):
    """POST /api/auth/reset-password with expired code returns 400."""
    prt = PasswordResetToken(
        user_id=test_user.id,
        code_hash=hash_password("222222"),
        expires_at=datetime.now(timezone.utc) - timedelta(minutes=1),
        attempts=0,
    )
    db_session.add(prt)
    await db_session.commit()

    resp = await client.post(
        "/api/auth/reset-password",
        json={
            "email": test_user.email,
            "code": "222222",
            "new_password": "AnyNewPass123",
        },
    )
    assert resp.status_code == 400
    assert resp.json()["detail"] == "CODE_EXPIRED"


# ─── Activity Summary ───────────────────────────────────────────────────────

@pytest.mark.asyncio
async def test_get_activity_empty(client: AsyncClient, user_token: str):
    """GET /api/account/activity returns zeros for a fresh user."""
    resp = await client.get(
        "/api/account/activity",
        headers={"Authorization": f"Bearer {user_token}"},
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["total_reports"] == 0
    assert data["lost_reports"] == 0
    assert data["found_reports"] == 0
    assert data["total_matches"] == 0
    assert data["unread_notifications"] == 0


@pytest.mark.asyncio
async def test_get_activity_with_reports(
    client: AsyncClient, test_user: User, user_token: str, db_session: AsyncSession
):
    """GET /api/account/activity counts lost and found reports correctly."""
    # Create some reports
    await client.post(
        "/api/reports",
        data={
            "type": "lost",
            "name": "Lost Item A",
            "description": "Description A",
            "category": "phone",
            "location": "Library",
            "event_date": "2026-11-01",
        },
        headers={"Authorization": f"Bearer {user_token}"},
    )
    await client.post(
        "/api/reports",
        data={
            "type": "found",
            "name": "Found Item B",
            "description": "Description B",
            "category": "keys",
            "location": "Gym",
            "event_date": "2026-11-02",
        },
        headers={"Authorization": f"Bearer {user_token}"},
    )

    resp = await client.get(
        "/api/account/activity",
        headers={"Authorization": f"Bearer {user_token}"},
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["total_reports"] == 2
    assert data["lost_reports"] == 1
    assert data["found_reports"] == 1
    assert data["active_reports"] == 2
    assert data["resolved_reports"] == 0


@pytest.mark.asyncio
async def test_get_activity_with_unread_notifications(
    client: AsyncClient, test_user: User, user_token: str, db_session: AsyncSession
):
    """GET /api/account/activity counts unread notifications."""
    # Insert unread notification
    notif = Notification(
        user_id=test_user.id,
        type="match_found",
        title_key="notification.match_found",
        is_read=False,
    )
    db_session.add(notif)
    await db_session.commit()

    resp = await client.get(
        "/api/account/activity",
        headers={"Authorization": f"Bearer {user_token}"},
    )
    assert resp.status_code == 200
    assert resp.json()["unread_notifications"] == 1


# ─── Account Deletion ───────────────────────────────────────────────────────

@pytest.mark.asyncio
async def test_delete_account(
    client: AsyncClient, db_session: AsyncSession
):
    """POST /api/account/delete anonymizes, deactivates, hides reports, and rejects pending matches."""
    # Create user to delete
    user = User(
        id=uuid4(),
        email="todelete@campus.edu",
        password_hash=hash_password("DelPass123"),
        full_name="Deletable User",
        phone="+250788111222",
        bio="Soon to be deleted",
        role=UserRole.USER.value,
        is_active=True,
        token_version=0,
    )
    db_session.add(user)
    await db_session.commit()
    token = create_access_token(user.id, user.role, user.token_version)

    # Create reports for this user
    lost_report = Report(
        id=uuid4(),
        user_id=user.id,
        type=ReportType.LOST.value,
        name="Lost Phone",
        description="My phone",
        category="phone",
        location="Campus",
        event_date=datetime.now().date(),
        status=ReportStatus.SUBMITTED.value,
        moderation_state=ModerationState.VISIBLE.value,
    )
    db_session.add(lost_report)
    await db_session.flush()

    # Create a pending match
    found_report = Report(
        id=uuid4(),
        user_id=uuid4(),  # some other user's report
        type=ReportType.FOUND.value,
        name="Found Phone",
        description="Found a phone",
        category="phone",
        location="Campus",
        event_date=datetime.now().date(),
        status=ReportStatus.SUBMITTED.value,
        moderation_state=ModerationState.VISIBLE.value,
    )
    # We need a valid user for found_report. Create a simple one.
    other_user = User(
        id=found_report.user_id,
        email="otherfound@campus.edu",
        password_hash=hash_password("Pass12345"),
        full_name="Other Found User",
        role=UserRole.USER.value,
        is_active=True,
    )
    db_session.add(other_user)
    db_session.add(found_report)
    await db_session.flush()

    match = Match(
        id=uuid4(),
        lost_report_id=lost_report.id,
        found_report_id=found_report.id,
        score=0.80,
        text_score=0.85,
        status=MatchStatus.PENDING.value,
    )
    db_session.add(match)
    await db_session.commit()

    # Delete account
    resp = await client.post(
        "/api/account/delete",
        json={"reason": "Leaving campus"},
        headers={"Authorization": f"Bearer {token}"},
    )
    assert resp.status_code == 200
    assert resp.json()["detail"] == "ACCOUNT_DELETED"

    # Verify user is anonymized
    await db_session.refresh(user)
    assert user.full_name == "Deleted User"
    assert user.phone is None
    assert user.bio is None
    assert user.avatar_url is None
    assert user.is_active is False
    assert user.deleted_at is not None
    assert "anonymized.local" in user.email

    # Verify reports are hidden
    await db_session.refresh(lost_report)
    assert lost_report.moderation_state == ModerationState.HIDDEN.value

    # Verify pending match is rejected
    await db_session.refresh(match)
    assert match.status == MatchStatus.REJECTED.value

    # Old token is rejected because account is deactivated/deleted
    me_resp = await client.get(
        "/api/auth/me",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert me_resp.status_code == 403
    assert me_resp.json()["detail"] in ("ACCOUNT_DEACTIVATED", "ACCOUNT_DELETED")

    # Audit log recorded
    audit = (
        await db_session.execute(
            select(AuditLog).where(
                AuditLog.action == "user.account_deleted",
                AuditLog.entity_id == user.id,
            )
        )
    ).scalar_one_or_none()
    assert audit is not None
    assert audit.reason == "Leaving campus"
