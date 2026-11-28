"""Tests for Reports CRUD, search, filtering, pagination, status transitions, Cloudinary, and audit logs."""

import io
from datetime import date, timedelta
from uuid import UUID, uuid4

import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.audit_log import AuditLog
from app.models.match import Match, MatchStatus
from app.models.report import ModerationState, Report, ReportCategory, ReportStatus, ReportType
from app.models.user import User, UserRole
from app.security import create_access_token, hash_password


@pytest.fixture
def other_user_token(db_session: AsyncSession) -> tuple[User, str]:
    """Create a second regular user and return (user, token)."""
    user2 = User(
        id=uuid4(),
        email="other@example.com",
        password_hash=hash_password("OtherPass123"),
        full_name="Other User",
        role=UserRole.USER.value,
        is_active=True,
        token_version=0,
    )
    # We will persist user2 in an async fixture or inside tests
    return user2


# ─── Report Creation ─────────────────────────────────────────────────────────

@pytest.mark.asyncio
async def test_create_report_without_photo(
    client: AsyncClient, test_user: User, user_token: str, db_session: AsyncSession
):
    """Creating a report with valid form fields returns 201 and creates audit log."""
    payload = {
        "type": "lost",
        "name": "Blue Dell Laptop",
        "description": "Left in room 204 near the window",
        "category": "electronics",
        "location": "Main Building, Room 204",
        "event_date": "2026-11-01",
    }
    resp = await client.post(
        "/api/reports",
        data=payload,
        headers={"Authorization": f"Bearer {user_token}"},
    )
    assert resp.status_code == 201
    data = resp.json()
    assert data["name"] == "Blue Dell Laptop"
    assert data["type"] == "lost"
    assert data["category"] == "electronics"
    assert data["status"] == "submitted"
    assert data["moderation_state"] == "visible"
    assert data["image_url"] is None
    assert data["image_public_id"] is None
    assert data["user"]["full_name"] == "Test User"

    # Verify audit log was recorded in the same transaction
    audit_stmt = select(AuditLog).where(
        AuditLog.action == "report.created",
        AuditLog.entity_id == UUID(data["id"]),
    )
    audit = (await db_session.execute(audit_stmt)).scalar_one_or_none()
    assert audit is not None
    assert str(audit.actor_id) == str(test_user.id)
    assert audit.after["name"] == "Blue Dell Laptop"


@pytest.mark.asyncio
async def test_create_report_with_photo(
    client: AsyncClient, user_token: str, mock_cloudinary
):
    """Creating a report with an image mocks Cloudinary and stores URL and public_id."""
    fake_png = b"\x89PNG\r\n\x1a\n" + b"\x00" * 200
    files = {"file": ("sample.png", io.BytesIO(fake_png), "image/png")}
    payload = {
        "type": "found",
        "name": "Silver Watch",
        "description": "Casio silver watch found in library cafeteria",
        "category": "other",
        "location": "Library Cafeteria",
        "event_date": "2026-11-02",
    }
    resp = await client.post(
        "/api/reports",
        data=payload,
        files=files,
        headers={"Authorization": f"Bearer {user_token}"},
    )
    assert resp.status_code == 201
    data = resp.json()
    assert data["image_url"] is not None
    assert "https://res.cloudinary.com" in data["image_url"]
    assert data["image_public_id"] is not None
    assert data["image_public_id"] in mock_cloudinary


@pytest.mark.asyncio
async def test_create_report_invalid_image_type(client: AsyncClient, user_token: str):
    """Uploading an unsupported file format returns 400."""
    fake_txt = b"Hello world text file"
    files = {"file": ("notes.txt", io.BytesIO(fake_txt), "text/plain")}
    payload = {
        "type": "lost",
        "name": "Lost Notes",
        "description": "Notebook with physics notes",
        "category": "books",
        "location": "Library 1st floor",
        "event_date": "2026-11-03",
    }
    resp = await client.post(
        "/api/reports",
        data=payload,
        files=files,
        headers={"Authorization": f"Bearer {user_token}"},
    )
    assert resp.status_code == 400
    assert resp.json()["detail"] == "INVALID_IMAGE_FORMAT"


@pytest.mark.asyncio
async def test_create_report_image_too_large(client: AsyncClient, user_token: str):
    """Uploading an image larger than 5 MB returns 400."""
    too_large = b"\x89PNG\r\n\x1a\n" + b"\x00" * (6 * 1024 * 1024)
    files = {"file": ("big.png", io.BytesIO(too_large), "image/png")}
    payload = {
        "type": "lost",
        "name": "Big Photo Item",
        "description": "Huge image test",
        "category": "electronics",
        "location": "Engineering Lab",
        "event_date": "2026-11-03",
    }
    resp = await client.post(
        "/api/reports",
        data=payload,
        files=files,
        headers={"Authorization": f"Bearer {user_token}"},
    )
    assert resp.status_code == 400
    assert resp.json()["detail"] == "IMAGE_TOO_LARGE"


@pytest.mark.asyncio
async def test_create_report_unauthenticated(client: AsyncClient):
    """Unauthenticated users cannot create reports."""
    payload = {
        "type": "lost",
        "name": "Backpack",
        "description": "Black backpack",
        "category": "bag",
        "location": "Gym",
        "event_date": "2026-11-04",
    }
    resp = await client.post("/api/reports", data=payload)
    assert resp.status_code == 401


# ─── Search, Filter & Pagination ─────────────────────────────────────────────

@pytest.mark.asyncio
async def test_list_and_search_reports(
    client: AsyncClient, test_user: User, user_token: str
):
    """Reports can be searched by keyword and filtered by category, type, and date."""
    # Seed 3 distinct reports
    reports_data = [
        {"type": "lost", "name": "Apple iPhone 14 Pro", "description": "Space gray with clear case", "category": "phone", "location": "Science Block 3", "event_date": "2026-11-01"},
        {"type": "found", "name": "Black Leather Wallet", "description": "Contains student ID card", "category": "wallet", "location": "Cafeteria Terrace", "event_date": "2026-11-03"},
        {"type": "lost", "name": "Blue HP Laptop Bag", "description": "Left behind after math lecture", "category": "bag", "location": "Hall A", "event_date": "2026-11-05"},
    ]
    for r in reports_data:
        resp = await client.post(
            "/api/reports",
            data=r,
            headers={"Authorization": f"Bearer {user_token}"},
        )
        assert resp.status_code == 201

    # 1. Search text 'iPhone'
    res = await client.get(
        "/api/reports?search=iPhone",
        headers={"Authorization": f"Bearer {user_token}"},
    )
    assert res.status_code == 200
    data = res.json()
    assert data["total"] == 1
    assert data["items"][0]["name"] == "Apple iPhone 14 Pro"

    # 2. Filter by type 'found'
    res = await client.get(
        "/api/reports?type=found",
        headers={"Authorization": f"Bearer {user_token}"},
    )
    assert res.status_code == 200
    assert res.json()["total"] == 1
    assert res.json()["items"][0]["category"] == "wallet"

    # 3. Filter by category 'bag'
    res = await client.get(
        "/api/reports?category=bag",
        headers={"Authorization": f"Bearer {user_token}"},
    )
    assert res.status_code == 200
    assert res.json()["total"] == 1
    assert res.json()["items"][0]["name"] == "Blue HP Laptop Bag"

    # 4. Filter by date range (from 2026-11-02 to 2026-11-04)
    res = await client.get(
        "/api/reports?date_from=2026-11-02&date_to=2026-11-04",
        headers={"Authorization": f"Bearer {user_token}"},
    )
    assert res.status_code == 200
    assert res.json()["total"] == 1
    assert res.json()["items"][0]["name"] == "Black Leather Wallet"


@pytest.mark.asyncio
async def test_reports_pagination(client: AsyncClient, user_token: str):
    """Pagination splits results correctly across pages."""
    for i in range(5):
        await client.post(
            "/api/reports",
            data={
                "type": "lost",
                "name": f"Item number {i}",
                "description": f"Description {i}",
                "category": "books",
                "location": "Library",
                "event_date": "2026-11-01",
            },
            headers={"Authorization": f"Bearer {user_token}"},
        )

    # Page 1, limit 2
    res_p1 = await client.get(
        "/api/reports?page=1&limit=2",
        headers={"Authorization": f"Bearer {user_token}"},
    )
    assert res_p1.status_code == 200
    d1 = res_p1.json()
    assert len(d1["items"]) == 2
    assert d1["page"] == 1
    assert d1["limit"] == 2
    assert d1["total_pages"] == 3

    # Page 2, limit 2
    res_p2 = await client.get(
        "/api/reports?page=2&limit=2",
        headers={"Authorization": f"Bearer {user_token}"},
    )
    assert res_p2.status_code == 200
    d2 = res_p2.json()
    assert len(d2["items"]) == 2
    assert d2["page"] == 2

    # Verify items are different between pages
    p1_ids = {item["id"] for item in d1["items"]}
    p2_ids = {item["id"] for item in d2["items"]}
    assert p1_ids.isdisjoint(p2_ids)


# ─── My Reports ─────────────────────────────────────────────────────────────

@pytest.mark.asyncio
async def test_list_my_reports(
    client: AsyncClient, db_session: AsyncSession, test_user: User, user_token: str
):
    """GET /api/reports/my only returns reports created by the current user."""
    # User 1 creates report
    await client.post(
        "/api/reports",
        data={
            "type": "lost",
            "name": "User 1 Keys",
            "description": "Ring with 3 keys",
            "category": "keys",
            "location": "Dorm 4",
            "event_date": "2026-11-01",
        },
        headers={"Authorization": f"Bearer {user_token}"},
    )

    # Create User 2
    user2 = User(
        id=uuid4(),
        email="user2@example.com",
        password_hash=hash_password("Pass12345"),
        full_name="Second User",
        role=UserRole.USER.value,
        is_active=True,
    )
    db_session.add(user2)
    await db_session.commit()
    user2_token = create_access_token(user2.id, user2.role, user2.token_version)

    # User 2 creates report
    await client.post(
        "/api/reports",
        data={
            "type": "found",
            "name": "User 2 Jacket",
            "description": "Denim jacket",
            "category": "clothing",
            "location": "Sports Ground",
            "event_date": "2026-11-02",
        },
        headers={"Authorization": f"Bearer {user2_token}"},
    )

    # User 1 checks my reports
    res1 = await client.get("/api/reports/my", headers={"Authorization": f"Bearer {user_token}"})
    assert res1.status_code == 200
    d1 = res1.json()
    assert d1["total"] == 1
    assert d1["items"][0]["name"] == "User 1 Keys"

    # User 2 checks my reports
    res2 = await client.get("/api/reports/my", headers={"Authorization": f"Bearer {user2_token}"})
    assert res2.status_code == 200
    d2 = res2.json()
    assert d2["total"] == 1
    assert d2["items"][0]["name"] == "User 2 Jacket"


# ─── Report Details & Updates ───────────────────────────────────────────────

@pytest.mark.asyncio
async def test_get_report_details(client: AsyncClient, user_token: str):
    """GET /api/reports/{id} returns details for a visible report."""
    create_res = await client.post(
        "/api/reports",
        data={
            "type": "lost",
            "name": "Graphing Calculator",
            "description": "TI-84 Plus CE",
            "category": "electronics",
            "location": "Math department lounge",
            "event_date": "2026-11-05",
        },
        headers={"Authorization": f"Bearer {user_token}"},
    )
    report_id = create_res.json()["id"]

    res = await client.get(
        f"/api/reports/{report_id}",
        headers={"Authorization": f"Bearer {user_token}"},
    )
    assert res.status_code == 200
    assert res.json()["name"] == "Graphing Calculator"


@pytest.mark.asyncio
async def test_update_report_by_owner(
    client: AsyncClient, user_token: str, db_session: AsyncSession
):
    """Owner can update report details; audit log is written."""
    create_res = await client.post(
        "/api/reports",
        data={
            "type": "lost",
            "name": "Water Bottle",
            "description": "Metal thermos",
            "category": "other",
            "location": "Library entrance",
            "event_date": "2026-11-05",
        },
        headers={"Authorization": f"Bearer {user_token}"},
    )
    report_id = create_res.json()["id"]

    update_res = await client.patch(
        f"/api/reports/{report_id}",
        json={"location": "Library 2nd Floor, Room 210", "name": "Hydro Flask Thermos"},
        headers={"Authorization": f"Bearer {user_token}"},
    )
    assert update_res.status_code == 200
    data = update_res.json()
    assert data["name"] == "Hydro Flask Thermos"
    assert data["location"] == "Library 2nd Floor, Room 210"

    # Verify audit log recorded update with before/after state
    audit_stmt = select(AuditLog).where(
        AuditLog.action == "report.updated",
        AuditLog.entity_id == UUID(report_id),
    )
    audit = (await db_session.execute(audit_stmt)).scalar_one_or_none()
    assert audit is not None
    assert audit.before["name"] == "Water Bottle"
    assert audit.after["name"] == "Hydro Flask Thermos"


@pytest.mark.asyncio
async def test_update_report_forbidden_for_other_user(
    client: AsyncClient, db_session: AsyncSession, user_token: str
):
    """A user cannot edit another user's report."""
    create_res = await client.post(
        "/api/reports",
        data={
            "type": "lost",
            "name": "Private Ring",
            "description": "Gold ring",
            "category": "other",
            "location": "Gym locker",
            "event_date": "2026-11-05",
        },
        headers={"Authorization": f"Bearer {user_token}"},
    )
    report_id = create_res.json()["id"]

    # Other user attempts edit
    other = User(
        id=uuid4(),
        email="stranger@example.com",
        password_hash=hash_password("Pass1234"),
        full_name="Stranger",
        role=UserRole.USER.value,
        is_active=True,
    )
    db_session.add(other)
    await db_session.commit()
    stranger_token = create_access_token(other.id, other.role, other.token_version)

    update_res = await client.patch(
        f"/api/reports/{report_id}",
        json={"name": "Hacked Name"},
        headers={"Authorization": f"Bearer {stranger_token}"},
    )
    assert update_res.status_code == 403
    assert update_res.json()["detail"] == "PERMISSION_DENIED"


# ─── Status Rules ────────────────────────────────────────────────────────────

@pytest.mark.asyncio
async def test_status_transition_resolved_blocked_without_confirmed_match(
    client: AsyncClient, user_token: str
):
    """User cannot mark a report resolved directly without a confirmed match."""
    create_res = await client.post(
        "/api/reports",
        data={
            "type": "lost",
            "name": "Headphones",
            "description": "Sony WH-1000XM4",
            "category": "electronics",
            "location": "Quiet Study Hall",
            "event_date": "2026-11-05",
        },
        headers={"Authorization": f"Bearer {user_token}"},
    )
    report_id = create_res.json()["id"]

    # Attempt to resolve directly
    resolve_res = await client.patch(
        f"/api/reports/{report_id}",
        json={"status": "resolved"},
        headers={"Authorization": f"Bearer {user_token}"},
    )
    assert resolve_res.status_code == 400
    assert resolve_res.json()["detail"] == "CANNOT_RESOLVE_WITHOUT_CONFIRMED_MATCH"


@pytest.mark.asyncio
async def test_status_transition_resolved_allowed_with_confirmed_match(
    client: AsyncClient, user_token: str, db_session: AsyncSession
):
    """User can mark a report resolved when a confirmed match exists."""
    # 1. Create lost report
    lost_res = await client.post(
        "/api/reports",
        data={
            "type": "lost",
            "name": "Brown Wallet",
            "description": "Leather wallet",
            "category": "wallet",
            "location": "Cafeteria",
            "event_date": "2026-11-05",
        },
        headers={"Authorization": f"Bearer {user_token}"},
    )
    lost_id = lost_res.json()["id"]

    # 2. Create found report
    found_res = await client.post(
        "/api/reports",
        data={
            "type": "found",
            "name": "Found Brown Wallet",
            "description": "Found in cafeteria",
            "category": "wallet",
            "location": "Cafeteria",
            "event_date": "2026-11-05",
        },
        headers={"Authorization": f"Bearer {user_token}"},
    )
    found_id = found_res.json()["id"]

    # 3. Create a confirmed match in DB
    match = Match(
        id=uuid4(),
        lost_report_id=UUID(lost_id),
        found_report_id=UUID(found_id),
        score=0.88,
        text_score=0.90,
        status=MatchStatus.CONFIRMED.value,
    )
    db_session.add(match)
    await db_session.commit()

    # 4. Now resolving is permitted
    resolve_res = await client.patch(
        f"/api/reports/{lost_id}",
        json={"status": "resolved"},
        headers={"Authorization": f"Bearer {user_token}"},
    )
    assert resolve_res.status_code == 200
    assert resolve_res.json()["status"] == "resolved"


@pytest.mark.asyncio
async def test_status_transition_resolved_allowed_for_admin(
    client: AsyncClient, user_token: str, admin_token: str
):
    """An admin can resolve any report directly without a confirmed match."""
    create_res = await client.post(
        "/api/reports",
        data={
            "type": "lost",
            "name": "Admin Test Item",
            "description": "Admin manual resolution test",
            "category": "keys",
            "location": "Admin Office",
            "event_date": "2026-11-05",
        },
        headers={"Authorization": f"Bearer {user_token}"},
    )
    report_id = create_res.json()["id"]

    resolve_res = await client.patch(
        f"/api/reports/{report_id}",
        json={"status": "resolved"},
        headers={"Authorization": f"Bearer {admin_token}"},
    )
    assert resolve_res.status_code == 200
    assert resolve_res.json()["status"] == "resolved"


# ─── Photo Management (Upload & Delete) ──────────────────────────────────────

@pytest.mark.asyncio
async def test_upload_and_delete_report_image(
    client: AsyncClient, user_token: str, mock_cloudinary
):
    """Can upload a replacement photo and delete the photo from a report."""
    # 1. Create without photo
    create_res = await client.post(
        "/api/reports",
        data={
            "type": "found",
            "name": "USB Flash Drive",
            "description": "Kingston 64GB red",
            "category": "electronics",
            "location": "Computer Lab 1",
            "event_date": "2026-11-06",
        },
        headers={"Authorization": f"Bearer {user_token}"},
    )
    report_id = create_res.json()["id"]
    assert create_res.json()["image_url"] is None

    # 2. Upload image via POST /api/reports/{id}/image
    fake_png = b"\x89PNG\r\n\x1a\n" + b"\x00" * 150
    upload_res = await client.post(
        f"/api/reports/{report_id}/image",
        files={"file": ("usb.png", io.BytesIO(fake_png), "image/png")},
        headers={"Authorization": f"Bearer {user_token}"},
    )
    assert upload_res.status_code == 200
    data = upload_res.json()
    assert data["image_url"] is not None
    pub_id = data["image_public_id"]
    assert pub_id in mock_cloudinary

    # 3. Delete image via DELETE /api/reports/{id}/image
    del_res = await client.delete(
        f"/api/reports/{report_id}/image",
        headers={"Authorization": f"Bearer {user_token}"},
    )
    assert del_res.status_code == 200
    del_data = del_res.json()
    assert del_data["image_url"] is None
    assert del_data["image_public_id"] is None
    assert pub_id not in mock_cloudinary


# ─── Report Deletion ────────────────────────────────────────────────────────

@pytest.mark.asyncio
async def test_delete_report_owner(
    client: AsyncClient, user_token: str, mock_cloudinary, db_session: AsyncSession
):
    """Owner can delete report; photo is cleaned from Cloudinary; audit log recorded."""
    fake_png = b"\x89PNG\r\n\x1a\n" + b"\x00" * 100
    create_res = await client.post(
        "/api/reports",
        data={
            "type": "lost",
            "name": "Sunglasses",
            "description": "Ray-Ban black frame",
            "category": "clothing",
            "location": "Cafeteria courtyard",
            "event_date": "2026-11-06",
        },
        files={"file": ("shades.png", io.BytesIO(fake_png), "image/png")},
        headers={"Authorization": f"Bearer {user_token}"},
    )
    report_id = create_res.json()["id"]
    pub_id = create_res.json()["image_public_id"]
    assert pub_id in mock_cloudinary

    # Delete
    del_res = await client.delete(
        f"/api/reports/{report_id}",
        headers={"Authorization": f"Bearer {user_token}"},
    )
    assert del_res.status_code == 200
    assert del_res.json()["detail"] == "REPORT_DELETED"

    # Cloudinary asset was destroyed
    assert pub_id not in mock_cloudinary

    # DB record is gone
    get_res = await client.get(
        f"/api/reports/{report_id}",
        headers={"Authorization": f"Bearer {user_token}"},
    )
    assert get_res.status_code == 404

    # Audit log recorded
    audit_stmt = select(AuditLog).where(
        AuditLog.action == "report.deleted",
        AuditLog.entity_id == UUID(report_id),
    )
    audit = (await db_session.execute(audit_stmt)).scalar_one_or_none()
    assert audit is not None
    assert audit.before["name"] == "Sunglasses"


@pytest.mark.asyncio
async def test_delete_report_owner_cascades_dependencies(
    client: AsyncClient,
    test_user: User,
    user_token: str,
    test_user2: User,
    mock_cloudinary: dict,
    db_session: AsyncSession,
):
    """User deleting their report cascades dependent matches, conversations, messages, notifications and Cloudinary image."""
    from app.models.conversation import Conversation
    from app.models.message import Message
    from app.models.notification import Notification

    fake_pub_id = "test_user_del_pub"
    mock_cloudinary[fake_pub_id] = b"user_del_bytes"

    # Create lost report
    lost_rep = Report(
        id=uuid4(),
        user_id=test_user.id,
        type="lost",
        name="User Backpack",
        description="Black backpack",
        category="bag",
        location="Library floor 2",
        event_date=date.today(),
        image_public_id=fake_pub_id,
        status="submitted",
        moderation_state="visible",
    )
    db_session.add(lost_rep)

    # Create found report
    found_rep = Report(
        id=uuid4(),
        user_id=test_user2.id,
        type="found",
        name="Found Black Backpack",
        description="Black backpack found in library",
        category="bag",
        location="Library",
        event_date=date.today(),
        status="submitted",
        moderation_state="visible",
    )
    db_session.add(found_rep)
    await db_session.commit()

    # Create match
    match = Match(
        id=uuid4(),
        lost_report_id=lost_rep.id,
        found_report_id=found_rep.id,
        score=0.90,
        text_score=0.90,
        status="pending",
    )
    db_session.add(match)
    await db_session.commit()

    # Create conversation
    conv = Conversation(id=uuid4(), match_id=match.id)
    db_session.add(conv)
    await db_session.commit()

    # Create message
    msg = Message(id=uuid4(), conversation_id=conv.id, sender_id=test_user.id, body="Hi there")
    db_session.add(msg)

    # Create notification
    notif = Notification(
        id=uuid4(),
        user_id=test_user2.id,
        type="match_found",
        title_key="notification.match_found",
        payload={"match_id": str(match.id), "report_id": str(found_rep.id), "other_report_id": str(lost_rep.id)},
    )
    db_session.add(notif)
    await db_session.commit()

    # User deletes the lost report
    del_res = await client.delete(
        f"/api/reports/{lost_rep.id}",
        headers={"Authorization": f"Bearer {user_token}"},
    )
    assert del_res.status_code == 200

    # Image destroyed
    assert fake_pub_id not in mock_cloudinary

    # All dependent rows removed
    assert (await db_session.execute(select(Report).where(Report.id == lost_rep.id))).scalar_one_or_none() is None
    assert (await db_session.execute(select(Match).where(Match.id == match.id))).scalar_one_or_none() is None
    assert (await db_session.execute(select(Conversation).where(Conversation.id == conv.id))).scalar_one_or_none() is None
    assert (await db_session.execute(select(Message).where(Message.id == msg.id))).scalar_one_or_none() is None
    assert (await db_session.execute(select(Notification).where(Notification.id == notif.id))).scalar_one_or_none() is None


# ─── Phase 2 Fixes Verification Tests ────────────────────────────────────────

@pytest.mark.asyncio
async def test_unauthenticated_reports_access_rejected(
    client: AsyncClient, user_token: str
):
    """GET /api/reports and GET /api/reports/{id} require authentication (401)."""
    # 1. GET /api/reports without token -> 401
    resp_list = await client.get("/api/reports")
    assert resp_list.status_code == 401

    # 2. Create a report with token to test GET /{id}
    create_resp = await client.post(
        "/api/reports",
        data={
            "type": "lost",
            "name": "Auth Test Item",
            "description": "Requires auth to view",
            "category": "phone",
            "location": "Cafeteria",
            "event_date": "2026-11-08",
        },
        headers={"Authorization": f"Bearer {user_token}"},
    )
    assert create_resp.status_code == 201
    report_id = create_resp.json()["id"]

    # 3. GET /api/reports/{id} without token -> 401
    resp_get = await client.get(f"/api/reports/{report_id}")
    assert resp_get.status_code == 401

    # 4. With token -> 200
    resp_get_auth = await client.get(
        f"/api/reports/{report_id}",
        headers={"Authorization": f"Bearer {user_token}"},
    )
    assert resp_get_auth.status_code == 200


@pytest.mark.asyncio
async def test_report_author_privacy_never_exposes_email_or_phone(
    client: AsyncClient, db_session: AsyncSession
):
    """Report responses expose ONLY author id, full_name and avatar_url (never email or phone)."""
    # Create author with sensitive phone and email
    author = User(
        id=uuid4(),
        email="sensitive_author@campus.edu",
        password_hash=hash_password("SecretPass123"),
        full_name="Secret Author",
        phone="+250788123456",
        avatar_url="https://res.cloudinary.com/demo/image/upload/avatar.jpg",
        role=UserRole.USER.value,
        is_active=True,
    )
    db_session.add(author)
    await db_session.commit()
    author_token = create_access_token(author.id, author.role, author.token_version)

    # Author creates a report
    create_resp = await client.post(
        "/api/reports",
        data={
            "type": "lost",
            "name": "Math Textbook",
            "description": "Calculus 9th edition",
            "category": "books",
            "location": "Science Library",
            "event_date": "2026-11-08",
        },
        headers={"Authorization": f"Bearer {author_token}"},
    )
    assert create_resp.status_code == 201
    report_data = create_resp.json()
    report_id = report_data["id"]

    # Verify create response author data
    author_summary = report_data["user"]
    assert author_summary is not None
    assert author_summary["id"] == str(author.id)
    assert author_summary["full_name"] == "Secret Author"
    assert author_summary["avatar_url"] == "https://res.cloudinary.com/demo/image/upload/avatar.jpg"
    assert "email" not in author_summary
    assert "phone" not in author_summary
    assert "password" not in author_summary
    assert "password_hash" not in author_summary
    assert "email" not in report_data
    assert "phone" not in report_data

    # Verify GET /api/reports/{id}
    get_resp = await client.get(
        f"/api/reports/{report_id}",
        headers={"Authorization": f"Bearer {author_token}"},
    )
    assert get_resp.status_code == 200
    get_author = get_resp.json()["user"]
    assert "email" not in get_author
    assert "phone" not in get_author

    # Verify GET /api/reports (list)
    list_resp = await client.get(
        "/api/reports",
        headers={"Authorization": f"Bearer {author_token}"},
    )
    assert list_resp.status_code == 200
    first_item_user = list_resp.json()["items"][0]["user"]
    assert "email" not in first_item_user
    assert "phone" not in first_item_user


@pytest.mark.asyncio
async def test_normal_user_status_transition_restrictions(
    client: AsyncClient, user_token: str, admin_token: str
):
    """Normal users cannot set status to under_review, matched, or submitted via PATCH.

    Only admins can set those statuses; normal users may only request resolved (with confirmed match).
    """
    create_resp = await client.post(
        "/api/reports",
        data={
            "type": "lost",
            "name": "Status Test Backpack",
            "description": "Black Osprey bag",
            "category": "bag",
            "location": "Gym",
            "event_date": "2026-11-07",
        },
        headers={"Authorization": f"Bearer {user_token}"},
    )
    assert create_resp.status_code == 201
    report_id = create_resp.json()["id"]

    # 1. Normal user attempts to set under_review -> 403 Forbidden
    resp_under_review = await client.patch(
        f"/api/reports/{report_id}",
        json={"status": "under_review"},
        headers={"Authorization": f"Bearer {user_token}"},
    )
    assert resp_under_review.status_code == 403
    assert resp_under_review.json()["detail"] == "STATUS_RESTRICTED_TO_SYSTEM_OR_ADMIN"

    # 2. Normal user attempts to set matched -> 403 Forbidden
    resp_matched = await client.patch(
        f"/api/reports/{report_id}",
        json={"status": "matched"},
        headers={"Authorization": f"Bearer {user_token}"},
    )
    assert resp_matched.status_code == 403
    assert resp_matched.json()["detail"] == "STATUS_RESTRICTED_TO_SYSTEM_OR_ADMIN"

    # 3. Normal user attempts to set submitted -> 403 Forbidden
    resp_submitted = await client.patch(
        f"/api/reports/{report_id}",
        json={"status": "submitted"},
        headers={"Authorization": f"Bearer {user_token}"},
    )
    assert resp_submitted.status_code == 403
    assert resp_submitted.json()["detail"] == "STATUS_CHANGE_NOT_PERMITTED"

    # 4. Admin CAN set under_review -> 200 OK
    admin_ur = await client.patch(
        f"/api/reports/{report_id}",
        json={"status": "under_review"},
        headers={"Authorization": f"Bearer {admin_token}"},
    )
    assert admin_ur.status_code == 200
    assert admin_ur.json()["status"] == "under_review"

    # 5. Admin CAN set matched -> 200 OK
    admin_m = await client.patch(
        f"/api/reports/{report_id}",
        json={"status": "matched"},
        headers={"Authorization": f"Bearer {admin_token}"},
    )
    assert admin_m.status_code == 200
    assert admin_m.json()["status"] == "matched"


@pytest.mark.asyncio
async def test_category_validation_against_fixed_list(
    client: AsyncClient, user_token: str
):
    """Category must strictly match the fixed 9 categories."""
    valid_categories = [
        "phone", "electronics", "bag", "documents_id",
        "keys", "clothing", "books", "wallet", "other"
    ]

    # Invalid category on POST -> 422 Unprocessable Entity
    bad_create = await client.post(
        "/api/reports",
        data={
            "type": "lost",
            "name": "Invalid Category Item",
            "description": "Testing category validation",
            "category": "furniture",  # Not in fixed list
            "location": "Hallway",
            "event_date": "2026-11-08",
        },
        headers={"Authorization": f"Bearer {user_token}"},
    )
    assert bad_create.status_code == 422

    # Create a valid report
    good_create = await client.post(
        "/api/reports",
        data={
            "type": "lost",
            "name": "Valid Phone Item",
            "description": "Valid category phone",
            "category": "phone",
            "location": "Hallway",
            "event_date": "2026-11-08",
        },
        headers={"Authorization": f"Bearer {user_token}"},
    )
    assert good_create.status_code == 201
    rep_id = good_create.json()["id"]

    # Invalid category on PATCH -> 422
    bad_patch = await client.patch(
        f"/api/reports/{rep_id}",
        json={"category": "vehicle"},
        headers={"Authorization": f"Bearer {user_token}"},
    )
    assert bad_patch.status_code == 422

    # Invalid category filter on GET -> 422
    bad_filter = await client.get(
        "/api/reports?category=unknown_category",
        headers={"Authorization": f"Bearer {user_token}"},
    )
    assert bad_filter.status_code == 422

    # Verify each of the 9 valid categories can be updated to
    for cat in valid_categories:
        good_patch = await client.patch(
            f"/api/reports/{rep_id}",
            json={"category": cat},
            headers={"Authorization": f"Bearer {user_token}"},
        )
        assert good_patch.status_code == 200
        assert good_patch.json()["category"] == cat


@pytest.mark.asyncio
async def test_image_magic_bytes_content_validation(
    client: AsyncClient, user_token: str
):
    """Uploaded images are verified by actual magic bytes, not just client Content-Type."""
    # 1. Spoofed JPEG: text file with image/jpeg header -> 400 INVALID_IMAGE_CONTENT
    fake_text_bytes = b"This is plain text pretending to be a JPEG image!"
    spoofed_file = {"file": ("malicious.jpg", io.BytesIO(fake_text_bytes), "image/jpeg")}
    resp_spoof = await client.post(
        "/api/reports",
        data={
            "type": "found",
            "name": "Spoofed Image Item",
            "description": "Testing content spoofing",
            "category": "other",
            "location": "Computer Lab",
            "event_date": "2026-11-08",
        },
        files=spoofed_file,
        headers={"Authorization": f"Bearer {user_token}"},
    )
    assert resp_spoof.status_code == 400
    assert resp_spoof.json()["detail"] == "INVALID_IMAGE_CONTENT"

    # 2. Valid JPEG magic bytes (\xff\xd8\xff...) -> 201
    valid_jpeg = b"\xff\xd8\xff\xe0\x00\x10JFIF" + b"\x00" * 50
    resp_jpeg = await client.post(
        "/api/reports",
        data={
            "type": "found",
            "name": "Real JPEG Item",
            "description": "Real JPEG file",
            "category": "other",
            "location": "Computer Lab",
            "event_date": "2026-11-08",
        },
        files={"file": ("photo.jpg", io.BytesIO(valid_jpeg), "image/jpeg")},
        headers={"Authorization": f"Bearer {user_token}"},
    )
    assert resp_jpeg.status_code == 201
    assert resp_jpeg.json()["image_url"] is not None

    # 3. Valid PNG magic bytes (\x89PNG\r\n\x1a\n...) -> 201
    valid_png = b"\x89PNG\r\n\x1a\n" + b"\x00" * 50
    resp_png = await client.post(
        "/api/reports",
        data={
            "type": "found",
            "name": "Real PNG Item",
            "description": "Real PNG file",
            "category": "other",
            "location": "Computer Lab",
            "event_date": "2026-11-08",
        },
        files={"file": ("photo.png", io.BytesIO(valid_png), "image/png")},
        headers={"Authorization": f"Bearer {user_token}"},
    )
    assert resp_png.status_code == 201
    assert resp_png.json()["image_url"] is not None

    # 4. Valid WebP magic bytes (RIFF....WEBP...) -> 201
    valid_webp = b"RIFF\x24\x00\x00\x00WEBPVP8 " + b"\x00" * 50
    resp_webp = await client.post(
        "/api/reports",
        data={
            "type": "found",
            "name": "Real WebP Item",
            "description": "Real WebP file",
            "category": "other",
            "location": "Computer Lab",
            "event_date": "2026-11-08",
        },
        files={"file": ("photo.webp", io.BytesIO(valid_webp), "image/webp")},
        headers={"Authorization": f"Bearer {user_token}"},
    )
    assert resp_webp.status_code == 201
    assert resp_webp.json()["image_url"] is not None

    # 5. Disallowed client content type (e.g. application/pdf) -> 400 INVALID_IMAGE_FORMAT
    resp_disallowed = await client.post(
        "/api/reports",
        data={
            "type": "found",
            "name": "PDF Item",
            "description": "PDF file",
            "category": "other",
            "location": "Computer Lab",
            "event_date": "2026-11-08",
        },
        files={"file": ("doc.pdf", io.BytesIO(b"%PDF-1.5"), "application/pdf")},
        headers={"Authorization": f"Bearer {user_token}"},
    )
    assert resp_disallowed.status_code == 400
    assert resp_disallowed.json()["detail"] == "INVALID_IMAGE_FORMAT"


def test_test_db_safety_check():
    """Verify check_test_db_safety refuses when TEST_DATABASE_URL matches primary database."""
    from tests.conftest import check_test_db_safety

    primary = "postgresql+psycopg://user:pass@ep-test-pooler.neon.tech/neondb?sslmode=require"
    direct = "postgresql+psycopg://user:pass@ep-test.neon.tech/neondb?sslmode=require"

    # Exact match with primary -> raises UsageError
    with pytest.raises(pytest.UsageError, match="FATAL SAFETY VIOLATION"):
        check_test_db_safety(primary, primary, direct)

    # Exact match with direct -> raises UsageError
    with pytest.raises(pytest.UsageError, match="FATAL SAFETY VIOLATION"):
        check_test_db_safety(direct, primary, direct)

    # Same host and db path -> raises UsageError
    with pytest.raises(pytest.UsageError, match="FATAL SAFETY VIOLATION"):
        check_test_db_safety(
            "postgresql+psycopg://user2:pass2@ep-test.neon.tech/neondb",
            primary,
            direct,
        )

    # Distinct test branch -> passes safely
    check_test_db_safety(
        "postgresql+psycopg://user:pass@ep-branch-test.neon.tech/neondb",
        primary,
        direct,
    )
    # None or empty -> passes
    check_test_db_safety(None, primary, direct)


# ─── Item 1: match_cancelled notification on report deletion ─────────────────

@pytest.mark.asyncio
async def test_delete_report_with_pending_match_resets_counterpart_and_notifies(
    client: AsyncClient,
    test_user: User,
    user_token: str,
    test_user2: User,
    db_session: AsyncSession,
):
    """Deleting a report that has a pending match:
    - resets the counterpart to 'submitted' (if no other active match)
    - creates a match_cancelled notification for the counterpart owner
    """
    from app.models.conversation import Conversation
    from app.models.notification import Notification

    # Create lost report (test_user) and found report (test_user2)
    lost_rep = Report(
        id=uuid4(),
        user_id=test_user.id,
        type="lost", name="Lost Umbrella",
        description="Red with white spots",
        category="other", location="Cafeteria",
        event_date=date.today(), status="submitted", moderation_state="visible",
    )
    found_rep = Report(
        id=uuid4(),
        user_id=test_user2.id,
        type="found", name="Found Umbrella",
        description="Red umbrella found",
        category="other", location="Cafeteria",
        event_date=date.today(), status="matched", moderation_state="visible",
    )
    db_session.add_all([lost_rep, found_rep])
    await db_session.commit()

    pending_match = Match(
        id=uuid4(),
        lost_report_id=lost_rep.id,
        found_report_id=found_rep.id,
        score=0.88, text_score=0.85,
        status="pending",
    )
    db_session.add(pending_match)
    await db_session.commit()

    # Delete the lost report (which has the pending match)
    del_res = await client.delete(
        f"/api/reports/{lost_rep.id}",
        headers={"Authorization": f"Bearer {user_token}"},
    )
    assert del_res.status_code == 200

    # Counterpart (found_rep) should be reset to 'submitted'
    await db_session.refresh(found_rep)
    assert found_rep.status == ReportStatus.SUBMITTED.value

    # match_cancelled notification must exist for found_rep's owner (test_user2)
    notif = (await db_session.execute(
        select(Notification).where(
            Notification.user_id == test_user2.id,
            Notification.type == "match_cancelled",
        )
    )).scalar_one_or_none()
    assert notif is not None
    assert notif.payload["match_id"] == str(pending_match.id)


@pytest.mark.asyncio
async def test_delete_report_with_confirmed_match_resets_counterpart_and_notifies(
    client: AsyncClient,
    test_user: User,
    user_token: str,
    test_user2: User,
    db_session: AsyncSession,
):
    """Deleting a report with a confirmed match also triggers match_cancelled."""
    from app.models.notification import Notification

    lost_rep = Report(
        id=uuid4(), user_id=test_user.id, type="lost", name="Confirmed Lost Item",
        description="desc", category="phone", location="Library",
        event_date=date.today(), status="matched", moderation_state="visible",
    )
    found_rep = Report(
        id=uuid4(), user_id=test_user2.id, type="found", name="Confirmed Found Item",
        description="desc", category="phone", location="Library",
        event_date=date.today(), status="matched", moderation_state="visible",
    )
    db_session.add_all([lost_rep, found_rep])
    await db_session.commit()

    confirmed_match = Match(
        id=uuid4(),
        lost_report_id=lost_rep.id,
        found_report_id=found_rep.id,
        score=0.95, text_score=0.92,
        status="confirmed",
    )
    db_session.add(confirmed_match)
    await db_session.commit()

    del_res = await client.delete(
        f"/api/reports/{lost_rep.id}",
        headers={"Authorization": f"Bearer {user_token}"},
    )
    assert del_res.status_code == 200

    # Counterpart reset to submitted
    await db_session.refresh(found_rep)
    assert found_rep.status == ReportStatus.SUBMITTED.value

    # Notification created for counterpart owner
    notif = (await db_session.execute(
        select(Notification).where(
            Notification.user_id == test_user2.id,
            Notification.type == "match_cancelled",
        )
    )).scalar_one_or_none()
    assert notif is not None


@pytest.mark.asyncio
async def test_delete_report_counterpart_keeps_matched_if_another_active_match_exists(
    client: AsyncClient,
    test_user: User,
    user_token: str,
    test_user2: User,
    db_session: AsyncSession,
):
    """If the counterpart still has another active match, it stays at 'matched'."""
    from app.models.notification import Notification

    # Third user for the second found report
    from app.models.user import UserRole
    from app.security import hash_password
    user3 = User(
        id=uuid4(), email="user3_cancel@test.com",
        password_hash=hash_password("Pass1234"),
        full_name="User Three", role=UserRole.USER.value, is_active=True, token_version=0,
    )
    db_session.add(user3)

    lost_rep = Report(
        id=uuid4(), user_id=test_user.id, type="lost", name="Lost Wallet (3-way)",
        description="Brown wallet", category="wallet", location="Gym",
        event_date=date.today(), status="matched", moderation_state="visible",
    )
    found_rep = Report(
        id=uuid4(), user_id=test_user2.id, type="found", name="Found Wallet",
        description="Brown wallet found", category="wallet", location="Gym",
        event_date=date.today(), status="matched", moderation_state="visible",
    )
    # Another lost report for the same found report to keep it active
    lost_rep2 = Report(
        id=uuid4(), user_id=user3.id, type="lost", name="Lost Wallet (another)",
        description="Brown wallet", category="wallet", location="Gym",
        event_date=date.today(), status="matched", moderation_state="visible",
    )
    db_session.add_all([lost_rep, found_rep, lost_rep2])
    await db_session.commit()

    match1 = Match(
        id=uuid4(), lost_report_id=lost_rep.id, found_report_id=found_rep.id,
        score=0.80, text_score=0.78, status="pending",
    )
    match2 = Match(
        id=uuid4(), lost_report_id=lost_rep2.id, found_report_id=found_rep.id,
        score=0.82, text_score=0.80, status="pending",
    )
    db_session.add_all([match1, match2])
    await db_session.commit()

    # Delete lost_rep (linked by match1)
    del_res = await client.delete(
        f"/api/reports/{lost_rep.id}",
        headers={"Authorization": f"Bearer {user_token}"},
    )
    assert del_res.status_code == 200

    # found_rep still has match2 (pending) so must NOT be reset to submitted
    await db_session.refresh(found_rep)
    assert found_rep.status != ReportStatus.SUBMITTED.value

    # Notification must still have been sent
    notif = (await db_session.execute(
        select(Notification).where(
            Notification.user_id == test_user2.id,
            Notification.type == "match_cancelled",
        )
    )).scalar_one_or_none()
    assert notif is not None


@pytest.mark.asyncio
async def test_delete_report_with_rejected_match_no_notification(
    client: AsyncClient,
    test_user: User,
    user_token: str,
    test_user2: User,
    db_session: AsyncSession,
):
    """Deleting a report whose only match is 'rejected' sends no match_cancelled notification."""
    from app.models.notification import Notification

    lost_rep = Report(
        id=uuid4(), user_id=test_user.id, type="lost", name="Lost Key (rejected)",
        description="Campus key", category="keys", location="Parking",
        event_date=date.today(), status="submitted", moderation_state="visible",
    )
    found_rep = Report(
        id=uuid4(), user_id=test_user2.id, type="found", name="Found Key",
        description="Campus key found", category="keys", location="Parking",
        event_date=date.today(), status="submitted", moderation_state="visible",
    )
    db_session.add_all([lost_rep, found_rep])
    await db_session.commit()

    rejected_match = Match(
        id=uuid4(), lost_report_id=lost_rep.id, found_report_id=found_rep.id,
        score=0.70, text_score=0.65, status="rejected",
    )
    db_session.add(rejected_match)
    await db_session.commit()

    del_res = await client.delete(
        f"/api/reports/{lost_rep.id}",
        headers={"Authorization": f"Bearer {user_token}"},
    )
    assert del_res.status_code == 200

    # No match_cancelled notification — match was already rejected
    notif = (await db_session.execute(
        select(Notification).where(
            Notification.user_id == test_user2.id,
            Notification.type == "match_cancelled",
        )
    )).scalar_one_or_none()
    assert notif is None


@pytest.mark.asyncio
async def test_resolve_report_owner_cascades_counterpart_audit_notification_and_closes_chat(
    client: AsyncClient,
    test_user: User,
    user_token: str,
    test_user2: User,
    user2_token: str,
    db_session: AsyncSession,
):
    """Resolving a report with a confirmed match resolves counterpart, writes both audit logs, notifies counterpart owner, and closes chat."""
    from app.models.conversation import Conversation
    from app.models.notification import Notification

    lost_rep = Report(
        id=uuid4(),
        user_id=test_user.id,
        type="lost",
        name="Lost MacBook",
        description="Silver MacBook Pro 14",
        category="electronics",
        location="Library",
        event_date=date.today(),
        status="matched",
        moderation_state="visible",
    )
    found_rep = Report(
        id=uuid4(),
        user_id=test_user2.id,
        type="found",
        name="Found MacBook",
        description="Silver laptop found in library",
        category="electronics",
        location="Library",
        event_date=date.today(),
        status="matched",
        moderation_state="visible",
    )
    db_session.add_all([lost_rep, found_rep])
    await db_session.commit()

    match = Match(
        id=uuid4(),
        lost_report_id=lost_rep.id,
        found_report_id=found_rep.id,
        score=0.92,
        text_score=0.90,
        status=MatchStatus.CONFIRMED.value,
    )
    db_session.add(match)
    await db_session.flush()

    convo = Conversation(id=uuid4(), match_id=match.id)
    db_session.add(convo)
    await db_session.commit()

    # Owner of lost report marks it resolved
    res = await client.patch(
        f"/api/reports/{lost_rep.id}",
        json={"status": "resolved"},
        headers={"Authorization": f"Bearer {user_token}"},
    )
    assert res.status_code == 200
    assert res.json()["status"] == "resolved"

    # Counterpart report is also marked resolved in the same transaction
    await db_session.refresh(found_rep)
    assert found_rep.status == "resolved"

    # Audit logs exist for BOTH reports
    audits = (await db_session.execute(
        select(AuditLog).where(
            AuditLog.entity_id.in_([lost_rep.id, found_rep.id]),
            AuditLog.action == "report.status_changed",
        )
    )).scalars().all()
    audited_ids = {a.entity_id for a in audits}
    assert lost_rep.id in audited_ids
    assert found_rep.id in audited_ids

    # Counterpart owner received an in-app notification
    notif = (await db_session.execute(
        select(Notification).where(
            Notification.user_id == test_user2.id,
            Notification.type == "report_resolved",
        )
    )).scalar_one_or_none()
    assert notif is not None
    assert notif.payload["report_id"] == str(found_rep.id)

    # Chat is now closed
    conv_res = await client.get(
        f"/api/conversations/{convo.id}",
        headers={"Authorization": f"Bearer {user2_token}"},
    )
    assert conv_res.status_code == 200
    assert conv_res.json()["is_closed"] is True
