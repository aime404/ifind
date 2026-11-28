"""Tests for GET /api/stats/public endpoint."""

from datetime import UTC, date, datetime, timedelta
from uuid import uuid4

import pytest
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.match import Match, MatchStatus
from app.models.report import ModerationState, Report, ReportStatus, ReportType
from app.models.user import User


@pytest.mark.asyncio
async def test_public_stats_requires_authentication(client: AsyncClient):
    """Unauthenticated visitors receive 401 on GET /api/stats/public."""
    resp = await client.get("/api/stats/public")
    assert resp.status_code == 401


@pytest.mark.asyncio
async def test_public_stats_counts_visible_only_and_excludes_personal_data(
    client: AsyncClient,
    test_user: User,
    user_token: str,
    test_user2: User,
    db_session: AsyncSession,
):
    """Counts only visible reports and resolved matches in the last 30 days, with zero personal data."""
    now = datetime.now(UTC)
    old_date = now - timedelta(days=45)

    # Visible active lost & found reports
    r_lost_recent = Report(
        id=uuid4(),
        user_id=test_user.id,
        type=ReportType.LOST.value,
        name="Visible Lost Phone",
        description="Lost iPhone 15",
        category="phone",
        location="Library",
        event_date=date.today(),
        status=ReportStatus.RESOLVED.value,
        moderation_state=ModerationState.VISIBLE.value,
    )
    r_found_recent = Report(
        id=uuid4(),
        user_id=test_user2.id,
        type=ReportType.FOUND.value,
        name="Visible Found Phone",
        description="Found iPhone 15",
        category="phone",
        location="Library",
        event_date=date.today(),
        status=ReportStatus.RESOLVED.value,
        moderation_state=ModerationState.VISIBLE.value,
    )
    # Old resolved pair (> 30 days ago)
    r_lost_old = Report(
        id=uuid4(),
        user_id=test_user.id,
        type=ReportType.LOST.value,
        name="Old Lost Keys",
        description="Old keys",
        category="keys",
        location="Hall B",
        event_date=date.today(),
        status=ReportStatus.RESOLVED.value,
        moderation_state=ModerationState.VISIBLE.value,
        created_at=old_date,
        updated_at=old_date,
    )
    r_found_old = Report(
        id=uuid4(),
        user_id=test_user2.id,
        type=ReportType.FOUND.value,
        name="Old Found Keys",
        description="Old keys found",
        category="keys",
        location="Hall B",
        event_date=date.today(),
        status=ReportStatus.RESOLVED.value,
        moderation_state=ModerationState.VISIBLE.value,
        created_at=old_date,
        updated_at=old_date,
    )
    # Hidden lost report (must be excluded from total_lost)
    r_lost_hidden = Report(
        id=uuid4(),
        user_id=test_user.id,
        type=ReportType.LOST.value,
        name="Hidden Spam Report",
        description="Spam",
        category="other",
        location="Nowhere",
        event_date=date.today(),
        status=ReportStatus.SUBMITTED.value,
        moderation_state=ModerationState.HIDDEN.value,
    )
    # Pending (not resolved) found report
    r_found_active = Report(
        id=uuid4(),
        user_id=test_user2.id,
        type=ReportType.FOUND.value,
        name="Visible Active Bag",
        description="Black backpack",
        category="bag",
        location="Cafeteria",
        event_date=date.today(),
        status=ReportStatus.SUBMITTED.value,
        moderation_state=ModerationState.VISIBLE.value,
    )

    db_session.add_all([r_lost_recent, r_found_recent, r_lost_old, r_found_old, r_lost_hidden, r_found_active])
    await db_session.flush()

    recent_match = Match(
        id=uuid4(),
        lost_report_id=r_lost_recent.id,
        found_report_id=r_found_recent.id,
        score=0.91,
        text_score=0.89,
        status=MatchStatus.CONFIRMED.value,
    )
    old_match = Match(
        id=uuid4(),
        lost_report_id=r_lost_old.id,
        found_report_id=r_found_old.id,
        score=0.88,
        text_score=0.85,
        status=MatchStatus.CONFIRMED.value,
        created_at=old_date,
        updated_at=old_date,
    )
    db_session.add_all([recent_match, old_match])
    await db_session.commit()

    resp = await client.get(
        "/api/stats/public",
        headers={"Authorization": f"Bearer {user_token}"},
    )
    assert resp.status_code == 200
    data = resp.json()

    assert set(data.keys()) == {"items_reunited_last_30_days", "total_lost", "total_found"}
    assert data["items_reunited_last_30_days"] == 1
    assert data["total_lost"] == 2
    assert data["total_found"] == 3

    # Verify no personal data appears in response payload
    body = resp.text
    assert test_user.email not in body
    assert test_user2.email not in body
    assert test_user.full_name not in body
