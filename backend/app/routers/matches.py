"""Matches router — list, details, confirm, and reject matches."""

from uuid import UUID

from fastapi import APIRouter, BackgroundTasks, Depends, Query, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.dependencies import get_current_user
from app.models.match import Match, MatchStatus
from app.models.user import User
from app.schemas.match import (
    MatchListResponse,
    MatchRejectRequest,
    MatchResponse,
    ReportInMatchResponse,
)
from app.services.matching import (
    confirm_match,
    express_match_interest,
    get_match_by_id,
    list_user_matches,
    reject_match,
)

router = APIRouter(prefix="/matches", tags=["matches"])


def _format_match(match: Match) -> MatchResponse:
    """Helper to convert Match model to MatchResponse schema with populated report summaries."""
    return MatchResponse(
        id=match.id,
        lost_report_id=match.lost_report_id,
        found_report_id=match.found_report_id,
        score=match.score,
        text_score=match.text_score,
        status=match.status,
        created_at=match.created_at,
        updated_at=match.updated_at,
        conversation_id=match.conversation.id if match.conversation else None,
        lost_report=ReportInMatchResponse.model_validate(match.lost_report)
        if match.lost_report
        else None,
        found_report=ReportInMatchResponse.model_validate(match.found_report)
        if match.found_report
        else None,
    )


@router.get(
    "",
    response_model=MatchListResponse,
    summary="List matches involving reports created by the current user",
)
async def list_matches_endpoint(
    status: MatchStatus | None = Query(default=None, description="Filter by match status"),
    page: int = Query(default=1, ge=1, description="Page number"),
    limit: int = Query(default=20, ge=1, le=100, description="Items per page"),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """List matches for current user's reports with side-by-side details."""
    items, total, total_pages = await list_user_matches(
        db,
        user=current_user,
        match_status=status,
        page=page,
        limit=limit,
    )
    formatted = [_format_match(m) for m in items]
    return MatchListResponse(
        items=formatted,
        total=total,
        page=page,
        limit=limit,
        total_pages=total_pages,
    )


@router.get(
    "/{id}",
    response_model=MatchResponse,
    summary="Get match details including lost and found reports side-by-side",
)
async def get_match_endpoint(
    id: UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Fetch details of a single match if owned by the user or admin."""
    match = await get_match_by_id(db, match_id=id, user=current_user)
    return _format_match(match)


@router.post(
    "/{id}/interest",
    response_model=MatchResponse,
    summary="Express interest in a pending match (lost report owner)",
)
async def express_match_interest_endpoint(
    id: UUID,
    background_tasks: BackgroundTasks = BackgroundTasks(),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Lost-item owner expresses interest in a match without confirming it."""
    match = await express_match_interest(
        db,
        match_id=id,
        user=current_user,
        background_tasks=background_tasks,
    )
    return _format_match(match)


@router.post(
    "/{id}/confirm",
    response_model=MatchResponse,
    summary="Confirm a pending match (finder only)",
)
async def confirm_match_endpoint(
    id: UUID,
    background_tasks: BackgroundTasks = BackgroundTasks(),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Confirm a match, notify the counterpart user in-app and via email."""
    match = await confirm_match(
        db,
        match_id=id,
        user=current_user,
        background_tasks=background_tasks,
    )
    return _format_match(match)


@router.post(
    "/{id}/reject",
    response_model=MatchResponse,
    summary="Reject a match",
)
async def reject_match_endpoint(
    id: UUID,
    body: MatchRejectRequest = MatchRejectRequest(),
    background_tasks: BackgroundTasks = BackgroundTasks(),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Reject a match, notify counterpart, and revert reports to submitted if no other active match."""
    match = await reject_match(
        db,
        match_id=id,
        user=current_user,
        reason=body.reason,
        background_tasks=background_tasks,
    )
    return _format_match(match)
