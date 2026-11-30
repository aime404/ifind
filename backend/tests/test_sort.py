"""Tests for GET /api/reports sort parameter (newest / oldest)."""

from datetime import UTC, date, datetime, timedelta
from uuid import uuid4

import pytest
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.report import ModerationState, Report, ReportStatus, ReportType
from app.models.user import User


@pytest.mark.asyncio
async def test_list_reports_sort_newest_default(
    client: AsyncClient,
    test_user: User,
    user_token: str,
    db_session: AsyncSession,
):
    """Without explicit sort, results arrive newest-first."""
    base = datetime.now(UTC)
    older = Report(
        id=uuid4(),
        user_id=test_user.id,
        type=ReportType.LOST.value,
        name="Older Report",
        description="Older",
        category="phone",
        location="Library",
        event_date=date.today(),
        status=ReportStatus.SUBMITTED.value,
        moderation_state=ModerationState.VISIBLE.value,
        created_at=base - timedelta(hours=2),
        updated_at=base - timedelta(hours=2),
    )
    newer = Report(
        id=uuid4(),
        user_id=test_user.id,
        type=ReportType.LOST.value,
        name="Newer Report",
        description="Newer",
        category="phone",
        location="Library",
        event_date=date.today(),
        status=ReportStatus.SUBMITTED.value,
        moderation_state=ModerationState.VISIBLE.value,
        created_at=base,
        updated_at=base,
    )
    db_session.add_all([older, newer])
    await db_session.commit()

    resp = await client.get(
        "/api/reports",
        headers={"Authorization": f"Bearer {user_token}"},
        params={"limit": 100},
    )
    assert resp.status_code == 200
    names = [r["name"] for r in resp.json()["items"]]
    # "Newer Report" must appear before "Older Report"
    assert names.index("Newer Report") < names.index("Older Report")


@pytest.mark.asyncio
async def test_list_reports_sort_oldest(
    client: AsyncClient,
    test_user: User,
    user_token: str,
    db_session: AsyncSession,
):
    """sort=oldest returns reports in ascending created_at order."""
    base = datetime.now(UTC)
    oldest = Report(
        id=uuid4(),
        user_id=test_user.id,
        type=ReportType.FOUND.value,
        name="Oldest Report",
        description="First one",
        category="keys",
        location="Gate",
        event_date=date.today(),
        status=ReportStatus.SUBMITTED.value,
        moderation_state=ModerationState.VISIBLE.value,
        created_at=base - timedelta(hours=5),
        updated_at=base - timedelta(hours=5),
    )
    middle = Report(
        id=uuid4(),
        user_id=test_user.id,
        type=ReportType.FOUND.value,
        name="Middle Report",
        description="Middle",
        category="keys",
        location="Gate",
        event_date=date.today(),
        status=ReportStatus.SUBMITTED.value,
        moderation_state=ModerationState.VISIBLE.value,
        created_at=base - timedelta(hours=2),
        updated_at=base - timedelta(hours=2),
    )
    latest = Report(
        id=uuid4(),
        user_id=test_user.id,
        type=ReportType.FOUND.value,
        name="Latest Report",
        description="Newest",
        category="keys",
        location="Gate",
        event_date=date.today(),
        status=ReportStatus.SUBMITTED.value,
        moderation_state=ModerationState.VISIBLE.value,
        created_at=base,
        updated_at=base,
    )
    db_session.add_all([oldest, middle, latest])
    await db_session.commit()

    resp = await client.get(
        "/api/reports",
        headers={"Authorization": f"Bearer {user_token}"},
        params={"sort": "oldest", "limit": 100},
    )
    assert resp.status_code == 200
    names = [r["name"] for r in resp.json()["items"]]
    assert names.index("Oldest Report") < names.index("Middle Report")
    assert names.index("Middle Report") < names.index("Latest Report")


@pytest.mark.asyncio
async def test_list_reports_sort_newest_explicit(
    client: AsyncClient,
    test_user: User,
    user_token: str,
    db_session: AsyncSession,
):
    """sort=newest explicitly reverses oldest-first order."""
    base = datetime.now(UTC)
    early = Report(
        id=uuid4(),
        user_id=test_user.id,
        type=ReportType.LOST.value,
        name="Early Sort Report",
        description="Early",
        category="bag",
        location="Hall",
        event_date=date.today(),
        status=ReportStatus.SUBMITTED.value,
        moderation_state=ModerationState.VISIBLE.value,
        created_at=base - timedelta(hours=10),
        updated_at=base - timedelta(hours=10),
    )
    late = Report(
        id=uuid4(),
        user_id=test_user.id,
        type=ReportType.LOST.value,
        name="Late Sort Report",
        description="Late",
        category="bag",
        location="Hall",
        event_date=date.today(),
        status=ReportStatus.SUBMITTED.value,
        moderation_state=ModerationState.VISIBLE.value,
        created_at=base,
        updated_at=base,
    )
    db_session.add_all([early, late])
    await db_session.commit()

    resp = await client.get(
        "/api/reports",
        headers={"Authorization": f"Bearer {user_token}"},
        params={"sort": "newest", "limit": 100},
    )
    assert resp.status_code == 200
    names = [r["name"] for r in resp.json()["items"]]
    assert names.index("Late Sort Report") < names.index("Early Sort Report")
