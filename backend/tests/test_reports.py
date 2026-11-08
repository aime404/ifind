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
    res = await client.get("/api/reports?search=iPhone")
    assert res.status_code == 200
    data = res.json()
    assert data["total"] == 1
    assert data["items"][0]["name"] == "Apple iPhone 14 Pro"

    # 2. Filter by type 'found'
    res = await client.get("/api/reports?type=found")
    assert res.status_code == 200
    assert res.json()["total"] == 1
    assert res.json()["items"][0]["category"] == "wallet"

    # 3. Filter by category 'bag'
    res = await client.get("/api/reports?category=bag")
    assert res.status_code == 200
    assert res.json()["total"] == 1
    assert res.json()["items"][0]["name"] == "Blue HP Laptop Bag"

    # 4. Filter by date range (from 2026-11-02 to 2026-11-04)
    res = await client.get("/api/reports?date_from=2026-11-02&date_to=2026-11-04")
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
    res_p1 = await client.get("/api/reports?page=1&limit=2")
    assert res_p1.status_code == 200
    d1 = res_p1.json()
    assert len(d1["items"]) == 2
    assert d1["page"] == 1
    assert d1["limit"] == 2
    assert d1["total_pages"] == 3

    # Page 2, limit 2
    res_p2 = await client.get("/api/reports?page=2&limit=2")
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
