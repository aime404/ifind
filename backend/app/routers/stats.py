"""Stats router — authenticated public-facing aggregate counts (no personal data)."""

from __future__ import annotations

from datetime import UTC, datetime, timedelta

from fastapi import APIRouter, Depends
from pydantic import BaseModel
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import aliased

from app.database import get_db
from app.dependencies import get_current_user
from app.models.match import Match, MatchStatus
from app.models.report import ModerationState, Report, ReportStatus, ReportType
from app.models.user import User

router = APIRouter(prefix="/stats", tags=["stats"])


class PublicStatsResponse(BaseModel):
    """Aggregate campus counts across visible reports only (no personal data)."""

    items_reunited_last_30_days: int
    total_lost: int
    total_found: int


@router.get(
    "/public",
    response_model=PublicStatsResponse,
    summary="Authenticated campus summary counts (visible reports only)",
)
async def get_public_stats(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> PublicStatsResponse:
    """Return non-personal aggregate counts for visible reports and recent reunions."""
    since_30d = datetime.now(UTC) - timedelta(days=30)

    total_lost = (
        await db.execute(
            select(func.count())
            .select_from(Report)
            .where(
                Report.type == ReportType.LOST.value,
                Report.moderation_state == ModerationState.VISIBLE.value,
            )
        )
    ).scalar() or 0

    total_found = (
        await db.execute(
            select(func.count())
            .select_from(Report)
            .where(
                Report.type == ReportType.FOUND.value,
                Report.moderation_state == ModerationState.VISIBLE.value,
            )
        )
    ).scalar() or 0

    lost_rep = aliased(Report)
    found_rep = aliased(Report)

    reunited_30d = (
        await db.execute(
            select(func.count())
            .select_from(Match)
            .join(lost_rep, Match.lost_report_id == lost_rep.id)
            .join(found_rep, Match.found_report_id == found_rep.id)
            .where(
                Match.status == MatchStatus.CONFIRMED.value,
                lost_rep.status == ReportStatus.RESOLVED.value,
                found_rep.status == ReportStatus.RESOLVED.value,
                lost_rep.moderation_state == ModerationState.VISIBLE.value,
                found_rep.moderation_state == ModerationState.VISIBLE.value,
                lost_rep.updated_at >= since_30d,
            )
        )
    ).scalar() or 0

    return PublicStatsResponse(
        items_reunited_last_30_days=reunited_30d,
        total_lost=total_lost,
        total_found=total_found,
    )
