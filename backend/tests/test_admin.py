"""Tests for Phase 6 — Admin backend.

Coverage:
- Role checks: 401 for unauthenticated, 403 for normal users on every endpoint
- Stats and system info
- Reports: list, detail, moderation, status change (reason required), delete
- Matches: list, detail, admin confirm/reject (reason required), audit row written
- Users: list, detail, deactivate/reactivate, role promote/demote
- Self-demotion guard, last-admin guard
- Audit log: list, filters, CSV export (formula injection escaping)
"""

from __future__ import annotations

import uuid
from datetime import date, datetime, timezone
from uuid import uuid4

import pytest
import pytest_asyncio
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.audit_log import AuditLog
from app.models.match import Match, MatchStatus
from app.models.report import ModerationState, Report, ReportStatus, ReportType
from app.models.user import User, UserRole
from app.security import create_access_token, hash_password


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def _auth(token: str) -> dict:
    return {"Authorization": f"Bearer {token}"}


async def _make_user(db: AsyncSession, *, email: str, role: str = "user", is_active: bool = True) -> User:
    u = User(
        id=uuid4(),
        email=email,
        password_hash=hash_password("Pass1234"),
        full_name=f"User {email}",
        role=role,
        is_active=is_active,
        token_version=0,
    )
    db.add(u)
    await db.commit()
    await db.refresh(u)
    return u


async def _make_report(
    db: AsyncSession,
    *,
    user: User,
    name: str = "My item",
    type: str = "lost",
    status: str = "submitted",
    moderation_state: str = "visible",
) -> Report:
    r = Report(
        id=uuid4(),
        user_id=user.id,
        type=type,
        name=name,
        description="A description",
        category="phone",
        location="Library",
        event_date=date.today(),
        status=status,
        moderation_state=moderation_state,
    )
    db.add(r)
    await db.commit()
    await db.refresh(r)
    return r


async def _make_match(
    db: AsyncSession, *, lost_report: Report, found_report: Report, status: str = "pending"
) -> Match:
    m = Match(
        id=uuid4(),
        lost_report_id=lost_report.id,
        found_report_id=found_report.id,
        score=0.85,
        text_score=0.80,
        status=status,
    )
    db.add(m)
    await db.commit()
    await db.refresh(m)
    return m


async def _count_audit_logs(db: AsyncSession, *, action: str) -> int:
    from sqlalchemy import func, select
    result = await db.execute(
        select(func.count()).select_from(AuditLog).where(AuditLog.action == action)
    )
    return result.scalar() or 0


# ---------------------------------------------------------------------------
# Fixtures
# ---------------------------------------------------------------------------

@pytest_asyncio.fixture
async def admin(db_session: AsyncSession) -> User:
    return await _make_user(db_session, email="admin_p6@test.com", role="admin")


@pytest_asyncio.fixture
def admin_tok(admin: User) -> str:
    return create_access_token(admin.id, admin.role, admin.token_version)


@pytest_asyncio.fixture
async def regular(db_session: AsyncSession) -> User:
    return await _make_user(db_session, email="regular_p6@test.com", role="user")


@pytest_asyncio.fixture
def regular_tok(regular: User) -> str:
    return create_access_token(regular.id, regular.role, regular.token_version)


@pytest_asyncio.fixture
async def another_user(db_session: AsyncSession) -> User:
    return await _make_user(db_session, email="another_p6@test.com", role="user")


# ---------------------------------------------------------------------------
# Auth / role guard tests (sample endpoints)
# ---------------------------------------------------------------------------

GUARDED_ENDPOINTS = [
    ("GET", "/api/admin/stats"),
    ("GET", "/api/admin/system"),
    ("GET", "/api/admin/reports"),
    ("GET", "/api/admin/matches"),
    ("GET", "/api/admin/users"),
    ("GET", "/api/admin/audit-logs"),
]


@pytest.mark.parametrize("method,path", GUARDED_ENDPOINTS)
async def test_admin_endpoints_require_auth(client: AsyncClient, method: str, path: str):
    resp = await client.request(method, path)
    assert resp.status_code == 401


@pytest.mark.parametrize("method,path", GUARDED_ENDPOINTS)
async def test_admin_endpoints_require_admin_role(
    client: AsyncClient, regular_tok: str, method: str, path: str
):
    resp = await client.request(method, path, headers=_auth(regular_tok))
    assert resp.status_code == 403


# ---------------------------------------------------------------------------
# Stats
# ---------------------------------------------------------------------------

async def test_stats_ok(client: AsyncClient, admin_tok: str, db_session: AsyncSession, admin: User):
    # Create a report to make stats non-trivial
    await _make_report(db_session, user=admin)
    resp = await client.get("/api/admin/stats", headers=_auth(admin_tok))
    assert resp.status_code == 200
    data = resp.json()
    assert "total_users" in data
    assert "reports_by_type" in data
    assert "active_matches" in data
    assert "resolved_rate" in data
    assert "reports_per_day" in data
    assert "reports_by_category" in data
    assert "match_outcomes" in data


# ---------------------------------------------------------------------------
# System info
# ---------------------------------------------------------------------------

async def test_system_info(client: AsyncClient, admin_tok: str):
    resp = await client.get("/api/admin/system", headers=_auth(admin_tok))
    assert resp.status_code == 200
    data = resp.json()
    assert "match_threshold" in data
    assert "notification_counts" in data
    assert "total" in data["notification_counts"]
    assert "unread" in data["notification_counts"]
    assert "email_sent" in data["notification_counts"]
    assert "smtp_configured" in data
    assert isinstance(data["smtp_configured"], bool)
    # Must never expose credentials
    body_text = resp.text
    assert "SMTP_APP_PASSWORD" not in body_text
    assert "JWT_SECRET" not in body_text


# ---------------------------------------------------------------------------
# Reports admin
# ---------------------------------------------------------------------------

async def test_admin_list_reports(
    client: AsyncClient, admin_tok: str, db_session: AsyncSession, admin: User
):
    await _make_report(db_session, user=admin, name="Laptop")
    resp = await client.get("/api/admin/reports", headers=_auth(admin_tok))
    assert resp.status_code == 200
    data = resp.json()
    assert data["total"] >= 1
    assert isinstance(data["items"], list)


async def test_admin_list_reports_filter_type(
    client: AsyncClient, admin_tok: str, db_session: AsyncSession, admin: User
):
    await _make_report(db_session, user=admin, name="Found Watch", type="found")
    resp = await client.get("/api/admin/reports?type=found", headers=_auth(admin_tok))
    assert resp.status_code == 200
    for item in resp.json()["items"]:
        assert item["type"] == "found"


async def test_admin_get_report(
    client: AsyncClient, admin_tok: str, db_session: AsyncSession, admin: User
):
    report = await _make_report(db_session, user=admin, name="Backpack")
    resp = await client.get(f"/api/admin/reports/{report.id}", headers=_auth(admin_tok))
    assert resp.status_code == 200
    assert resp.json()["name"] == "Backpack"


async def test_admin_hide_report_writes_audit(
    client: AsyncClient, admin_tok: str, db_session: AsyncSession, admin: User
):
    report = await _make_report(db_session, user=admin)
    resp = await client.patch(
        f"/api/admin/reports/{report.id}/moderation",
        json={"state": "hidden", "reason": "Spam content"},
        headers=_auth(admin_tok),
    )
    assert resp.status_code == 200
    assert resp.json()["moderation_state"] == "hidden"
    n = await _count_audit_logs(db_session, action="report.moderation.hidden")
    assert n >= 1


async def test_admin_flag_report(
    client: AsyncClient, admin_tok: str, db_session: AsyncSession, admin: User
):
    report = await _make_report(db_session, user=admin)
    resp = await client.patch(
        f"/api/admin/reports/{report.id}/moderation",
        json={"state": "flagged"},
        headers=_auth(admin_tok),
    )
    assert resp.status_code == 200
    assert resp.json()["moderation_state"] == "flagged"


async def test_admin_restore_report(
    client: AsyncClient, admin_tok: str, db_session: AsyncSession, admin: User
):
    report = await _make_report(db_session, user=admin, moderation_state="hidden")
    resp = await client.patch(
        f"/api/admin/reports/{report.id}/moderation",
        json={"state": "visible"},
        headers=_auth(admin_tok),
    )
    assert resp.status_code == 200
    assert resp.json()["moderation_state"] == "visible"


async def test_admin_status_change_requires_reason(
    client: AsyncClient, admin_tok: str, db_session: AsyncSession, admin: User
):
    report = await _make_report(db_session, user=admin)
    resp = await client.patch(
        f"/api/admin/reports/{report.id}/status",
        json={"status": "under_review", "reason": ""},
        headers=_auth(admin_tok),
    )
    # Empty reason should be rejected
    assert resp.status_code in (400, 422)


async def test_admin_status_change_ok_with_reason(
    client: AsyncClient, admin_tok: str, db_session: AsyncSession, admin: User
):
    report = await _make_report(db_session, user=admin)
    resp = await client.patch(
        f"/api/admin/reports/{report.id}/status",
        json={"status": "under_review", "reason": "Needs review"},
        headers=_auth(admin_tok),
    )
    assert resp.status_code == 200
    assert resp.json()["status"] == "under_review"
    n = await _count_audit_logs(db_session, action="report.admin_status_change")
    assert n >= 1


async def test_admin_delete_report(
    client: AsyncClient, admin_tok: str, db_session: AsyncSession, admin: User
):
    report = await _make_report(db_session, user=admin)
    resp = await client.delete(f"/api/admin/reports/{report.id}", headers=_auth(admin_tok))
    assert resp.status_code == 204
    # Confirm it's gone
    resp2 = await client.get(f"/api/admin/reports/{report.id}", headers=_auth(admin_tok))
    assert resp2.status_code == 404


# ---------------------------------------------------------------------------
# Matches admin
# ---------------------------------------------------------------------------

async def test_admin_list_matches(
    client: AsyncClient, admin_tok: str, db_session: AsyncSession, admin: User, another_user: User
):
    r1 = await _make_report(db_session, user=admin, type="lost")
    r2 = await _make_report(db_session, user=another_user, type="found")
    await _make_match(db_session, lost_report=r1, found_report=r2)
    resp = await client.get("/api/admin/matches", headers=_auth(admin_tok))
    assert resp.status_code == 200
    data = resp.json()
    assert data["total"] >= 1
    # Items include score
    for item in data["items"]:
        assert "score" in item


async def test_admin_get_match_detail(
    client: AsyncClient, admin_tok: str, db_session: AsyncSession, admin: User, another_user: User
):
    r1 = await _make_report(db_session, user=admin, type="lost")
    r2 = await _make_report(db_session, user=another_user, type="found")
    m = await _make_match(db_session, lost_report=r1, found_report=r2)
    resp = await client.get(f"/api/admin/matches/{m.id}", headers=_auth(admin_tok))
    assert resp.status_code == 200
    data = resp.json()
    assert data["lost_report"] is not None
    assert data["found_report"] is not None


async def test_admin_confirm_match_requires_reason(
    client: AsyncClient, admin_tok: str, db_session: AsyncSession, admin: User, another_user: User
):
    r1 = await _make_report(db_session, user=admin, type="lost")
    r2 = await _make_report(db_session, user=another_user, type="found")
    m = await _make_match(db_session, lost_report=r1, found_report=r2)
    resp = await client.post(
        f"/api/admin/matches/{m.id}/confirm",
        json={"reason": ""},
        headers=_auth(admin_tok),
    )
    assert resp.status_code in (400, 422)


async def test_admin_confirm_match_writes_audit(
    client: AsyncClient, admin_tok: str, db_session: AsyncSession, admin: User, another_user: User
):
    r1 = await _make_report(db_session, user=admin, type="lost")
    r2 = await _make_report(db_session, user=another_user, type="found")
    m = await _make_match(db_session, lost_report=r1, found_report=r2)
    resp = await client.post(
        f"/api/admin/matches/{m.id}/confirm",
        json={"reason": "Verified by admin"},
        headers=_auth(admin_tok),
    )
    assert resp.status_code == 200
    assert resp.json()["status"] == "confirmed"
    n = await _count_audit_logs(db_session, action="match.admin_confirmed")
    assert n >= 1


async def test_admin_reject_match_requires_reason(
    client: AsyncClient, admin_tok: str, db_session: AsyncSession, admin: User, another_user: User
):
    r1 = await _make_report(db_session, user=admin, type="lost")
    r2 = await _make_report(db_session, user=another_user, type="found")
    m = await _make_match(db_session, lost_report=r1, found_report=r2)
    resp = await client.post(
        f"/api/admin/matches/{m.id}/reject",
        json={"reason": ""},
        headers=_auth(admin_tok),
    )
    assert resp.status_code in (400, 422)


async def test_admin_reject_match_writes_audit(
    client: AsyncClient, admin_tok: str, db_session: AsyncSession, admin: User, another_user: User
):
    r1 = await _make_report(db_session, user=admin, type="lost")
    r2 = await _make_report(db_session, user=another_user, type="found")
    m = await _make_match(db_session, lost_report=r1, found_report=r2)
    resp = await client.post(
        f"/api/admin/matches/{m.id}/reject",
        json={"reason": "False match"},
        headers=_auth(admin_tok),
    )
    assert resp.status_code == 200
    assert resp.json()["status"] == "rejected"
    n = await _count_audit_logs(db_session, action="match.admin_rejected")
    assert n >= 1


# ---------------------------------------------------------------------------
# Users admin
# ---------------------------------------------------------------------------

async def test_admin_list_users(client: AsyncClient, admin_tok: str, another_user: User):
    resp = await client.get("/api/admin/users", headers=_auth(admin_tok))
    assert resp.status_code == 200
    data = resp.json()
    assert data["total"] >= 1
    # Must never include passwords
    for item in data["items"]:
        assert "password_hash" not in item


async def test_admin_search_users(
    client: AsyncClient, admin_tok: str, db_session: AsyncSession
):
    await _make_user(db_session, email="findme_unique@test.com")
    resp = await client.get("/api/admin/users?q=findme_unique", headers=_auth(admin_tok))
    assert resp.status_code == 200
    assert resp.json()["total"] >= 1


async def test_admin_view_user_no_passwords(
    client: AsyncClient, admin_tok: str, another_user: User
):
    resp = await client.get(f"/api/admin/users/{another_user.id}", headers=_auth(admin_tok))
    assert resp.status_code == 200
    body = resp.text
    assert "password_hash" not in body
    assert "code_hash" not in body


async def test_admin_deactivate_user_writes_audit(
    client: AsyncClient, admin_tok: str, db_session: AsyncSession, admin: User, another_user: User
):
    resp = await client.patch(
        f"/api/admin/users/{another_user.id}/deactivate",
        json={"reason": "Policy violation"},
        headers=_auth(admin_tok),
    )
    assert resp.status_code == 200
    assert resp.json()["is_active"] is False
    n = await _count_audit_logs(db_session, action="user.deactivated")
    assert n >= 1


async def test_admin_reactivate_user(
    client: AsyncClient, admin_tok: str, db_session: AsyncSession, admin: User
):
    target = await _make_user(db_session, email="inactive@test.com", is_active=False)
    resp = await client.patch(
        f"/api/admin/users/{target.id}/reactivate",
        headers=_auth(admin_tok),
    )
    assert resp.status_code == 200
    assert resp.json()["is_active"] is True


async def test_admin_cannot_deactivate_self(
    client: AsyncClient, admin_tok: str, admin: User
):
    resp = await client.patch(
        f"/api/admin/users/{admin.id}/deactivate",
        json={},
        headers=_auth(admin_tok),
    )
    assert resp.status_code == 400
    assert "SELF" in resp.json()["detail"]


async def test_cannot_deactivate_last_admin(
    db_session: AsyncSession, admin: User
):
    """When only one active admin exists in the system, deactivating them must fail."""
    from app.services.admin import admin_deactivate_user
    dummy_actor = User(id=uuid4(), email="actor@test.com", role="admin")
    with pytest.raises(Exception) as exc_info:
        await admin_deactivate_user(db_session, actor=dummy_actor, user_id=admin.id)
    assert "LAST_ADMIN" in str(exc_info.value.detail)


async def test_admin_promote_user(
    client: AsyncClient, admin_tok: str, db_session: AsyncSession, admin: User, another_user: User
):
    resp = await client.patch(
        f"/api/admin/users/{another_user.id}/role",
        json={"role": "admin"},
        headers=_auth(admin_tok),
    )
    assert resp.status_code == 200
    assert resp.json()["role"] == "admin"


async def test_admin_cannot_change_own_role(
    client: AsyncClient, admin_tok: str, admin: User
):
    resp = await client.patch(
        f"/api/admin/users/{admin.id}/role",
        json={"role": "user"},
        headers=_auth(admin_tok),
    )
    assert resp.status_code == 400
    assert "OWN_ROLE" in resp.json()["detail"]


async def test_cannot_demote_last_admin(
    db_session: AsyncSession, admin: User
):
    """The last active admin cannot be demoted."""
    from app.services.admin import admin_set_user_role
    dummy_actor = User(id=uuid4(), email="actor@test.com", role="admin")
    with pytest.raises(Exception) as exc_info:
        await admin_set_user_role(db_session, actor=dummy_actor, user_id=admin.id, new_role="user")
    assert "LAST_ADMIN" in str(exc_info.value.detail)


# ---------------------------------------------------------------------------
# Audit logs
# ---------------------------------------------------------------------------

async def test_audit_log_list(
    client: AsyncClient, admin_tok: str, db_session: AsyncSession, admin: User
):
    # Create a report to generate an audit event (via moderation)
    report = await _make_report(db_session, user=admin)
    await client.patch(
        f"/api/admin/reports/{report.id}/moderation",
        json={"state": "flagged", "reason": "test"},
        headers=_auth(admin_tok),
    )
    resp = await client.get("/api/admin/audit-logs", headers=_auth(admin_tok))
    assert resp.status_code == 200
    data = resp.json()
    assert isinstance(data["items"], list)
    assert data["total"] >= 1
    # Each entry has required fields
    for entry in data["items"]:
        assert "action" in entry
        assert "entity_type" in entry
        assert "created_at" in entry


async def test_audit_log_filter_by_action(
    client: AsyncClient, admin_tok: str, db_session: AsyncSession, admin: User
):
    report = await _make_report(db_session, user=admin)
    await client.patch(
        f"/api/admin/reports/{report.id}/moderation",
        json={"state": "hidden"},
        headers=_auth(admin_tok),
    )
    resp = await client.get(
        "/api/admin/audit-logs?action=report.moderation.hidden",
        headers=_auth(admin_tok),
    )
    assert resp.status_code == 200
    for entry in resp.json()["items"]:
        assert "hidden" in entry["action"]


async def test_audit_log_csv_export(
    client: AsyncClient, admin_tok: str, db_session: AsyncSession, admin: User
):
    report = await _make_report(db_session, user=admin)
    await client.patch(
        f"/api/admin/reports/{report.id}/moderation",
        json={"state": "flagged"},
        headers=_auth(admin_tok),
    )
    resp = await client.get("/api/admin/audit-logs/export", headers=_auth(admin_tok))
    assert resp.status_code == 200
    assert "text/csv" in resp.headers["content-type"]
    csv_text = resp.text
    # Must have CSV header row
    assert "action" in csv_text
    assert "entity_type" in csv_text


async def test_audit_csv_formula_injection_escape():
    """CSV cells starting with = or + must be prefixed with ' to prevent formula injection."""
    from app.services.admin import _csv_cell
    assert _csv_cell("=cmd|' /C calc'!A0").startswith("'")
    assert _csv_cell("+1234").startswith("'")
    assert _csv_cell("-1234").startswith("'")
    assert _csv_cell("@SUM(A1)").startswith("'")
    # Safe values must be unchanged
    assert _csv_cell("normal text") == "normal text"
    assert _csv_cell("123") == "123"
    assert _csv_cell(None) == ""


async def test_audit_log_unauthenticated(client: AsyncClient):
    resp = await client.get("/api/admin/audit-logs")
    assert resp.status_code == 401


async def test_audit_log_forbidden_for_user(client: AsyncClient, regular_tok: str):
    resp = await client.get("/api/admin/audit-logs", headers=_auth(regular_tok))
    assert resp.status_code == 403


# ---------------------------------------------------------------------------
# Item 5: Report Deletion Cascades & Cloudinary Cleanup
# ---------------------------------------------------------------------------

async def test_admin_delete_report_cascades_dependencies_and_image(
    client: AsyncClient,
    admin_tok: str,
    db_session: AsyncSession,
    admin: User,
    another_user: User,
    mock_cloudinary: dict,
):
    from app.models.conversation import Conversation
    from app.models.message import Message
    from app.models.notification import Notification
    from sqlalchemy import select

    # 1. Setup mock cloudinary asset
    fake_pub_id = "test_pub_admin_del"
    mock_cloudinary[fake_pub_id] = b"image_data"

    # 2. Create reports
    lost_rep = await _make_report(db_session, user=admin, type="lost", name="MacBook Pro")
    lost_rep.image_public_id = fake_pub_id
    db_session.add(lost_rep)
    await db_session.commit()

    found_rep = await _make_report(db_session, user=another_user, type="found", name="Found MacBook")

    # 3. Create match
    match = await _make_match(db_session, lost_report=lost_rep, found_report=found_rep)

    # 4. Create conversation & message
    conv = Conversation(id=uuid4(), match_id=match.id)
    db_session.add(conv)
    await db_session.commit()

    msg = Message(id=uuid4(), conversation_id=conv.id, sender_id=admin.id, body="Hello finder!")
    db_session.add(msg)

    # 5. Create notification referencing match & report
    notif = Notification(
        id=uuid4(),
        user_id=another_user.id,
        type="match_found",
        title_key="notification.match_found",
        payload={"match_id": str(match.id), "report_id": str(lost_rep.id)},
    )
    db_session.add(notif)
    await db_session.commit()

    # 6. Admin deletes the lost report
    resp = await client.delete(f"/api/admin/reports/{lost_rep.id}", headers=_auth(admin_tok))
    assert resp.status_code == 204

    # 7. Verify all dependent rows and Cloudinary image are purged
    # Cloudinary image destroyed
    assert fake_pub_id not in mock_cloudinary

    # Report is gone
    rep_in_db = (await db_session.execute(select(Report).where(Report.id == lost_rep.id))).scalar_one_or_none()
    assert rep_in_db is None

    # Match is gone
    m_in_db = (await db_session.execute(select(Match).where(Match.id == match.id))).scalar_one_or_none()
    assert m_in_db is None

    # Conversation is gone
    c_in_db = (await db_session.execute(select(Conversation).where(Conversation.id == conv.id))).scalar_one_or_none()
    assert c_in_db is None

    # Message is gone
    msg_in_db = (await db_session.execute(select(Message).where(Message.id == msg.id))).scalar_one_or_none()
    assert msg_in_db is None

    # Notification is gone
    n_in_db = (await db_session.execute(select(Notification).where(Notification.id == notif.id))).scalar_one_or_none()
    assert n_in_db is None

    # Audit log recorded
    audit_count = await _count_audit_logs(db_session, action="report.deleted")
    assert audit_count >= 1


# ---------------------------------------------------------------------------
# Item 6: Guard against Reactivating / Changing Role of Deleted Account
# ---------------------------------------------------------------------------

async def test_admin_cannot_reactivate_deleted_user(
    client: AsyncClient,
    admin_tok: str,
    db_session: AsyncSession,
):
    del_user = await _make_user(db_session, email="deleted_user@test.com", is_active=False)
    del_user.deleted_at = datetime.now(timezone.utc)
    db_session.add(del_user)
    await db_session.commit()

    resp = await client.patch(
        f"/api/admin/users/{del_user.id}/reactivate",
        headers=_auth(admin_tok),
    )
    assert resp.status_code == 400
    assert "DELETED" in resp.json()["detail"]


async def test_admin_cannot_change_role_of_deleted_user(
    client: AsyncClient,
    admin_tok: str,
    db_session: AsyncSession,
):
    del_user = await _make_user(db_session, email="deleted_user_role@test.com", is_active=False)
    del_user.deleted_at = datetime.now(timezone.utc)
    db_session.add(del_user)
    await db_session.commit()

    resp = await client.patch(
        f"/api/admin/users/{del_user.id}/role",
        json={"role": "admin"},
        headers=_auth(admin_tok),
    )
    assert resp.status_code == 400
    assert "DELETED" in resp.json()["detail"]


async def test_admin_cannot_deactivate_deleted_user(
    client: AsyncClient,
    admin_tok: str,
    db_session: AsyncSession,
):
    del_user = await _make_user(db_session, email="deleted_user_deact@test.com", is_active=False)
    del_user.deleted_at = datetime.now(timezone.utc)
    db_session.add(del_user)
    await db_session.commit()

    resp = await client.patch(
        f"/api/admin/users/{del_user.id}/deactivate",
        json={"reason": "attempt on deleted"},
        headers=_auth(admin_tok),
    )
    assert resp.status_code == 400
    assert "DELETED" in resp.json()["detail"]


async def test_admin_resolve_report_cascades_counterpart_audit_notification_and_closes_chat(
    client: AsyncClient,
    admin_tok: str,
    db_session: AsyncSession,
):
    """Admin resolving a report with a confirmed match resolves counterpart, logs both audits, notifies owner, and closes chat."""
    from sqlalchemy import select
    from app.models.conversation import Conversation
    from app.models.notification import Notification

    owner1 = await _make_user(db_session, email="res_owner1@test.com")
    owner2 = await _make_user(db_session, email="res_owner2@test.com")
    owner2_tok = create_access_token(owner2.id, owner2.role, owner2.token_version)

    lost_rep = await _make_report(db_session, user=owner1, name="Admin Lost Keys", type="lost", status="matched")
    found_rep = await _make_report(db_session, user=owner2, name="Admin Found Keys", type="found", status="matched")
    match = await _make_match(db_session, lost_report=lost_rep, found_report=found_rep, status="confirmed")

    convo = Conversation(id=uuid4(), match_id=match.id)
    db_session.add(convo)
    await db_session.commit()

    resp = await client.patch(
        f"/api/admin/reports/{lost_rep.id}/status",
        json={"status": "resolved", "reason": "Confirmed returned at security desk"},
        headers=_auth(admin_tok),
    )
    assert resp.status_code == 200
    assert resp.json()["status"] == "resolved"

    await db_session.refresh(found_rep)
    assert found_rep.status == "resolved"

    # Both reports have audit log rows
    audits = (await db_session.execute(
        select(AuditLog).where(
            AuditLog.entity_id.in_([lost_rep.id, found_rep.id]),
            AuditLog.action == "report.admin_status_change",
        )
    )).scalars().all()
    assert {a.entity_id for a in audits} == {lost_rep.id, found_rep.id}

    # Counterpart owner received notification
    notif = (await db_session.execute(
        select(Notification).where(
            Notification.user_id == owner2.id,
            Notification.type == "report_resolved",
        )
    )).scalar_one_or_none()
    assert notif is not None

    # Chat conversation is closed
    conv_res = await client.get(f"/api/conversations/{convo.id}", headers=_auth(owner2_tok))
    assert conv_res.status_code == 200
    assert conv_res.json()["is_closed"] is True
