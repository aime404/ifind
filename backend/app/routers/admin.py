"""Admin router — all endpoints require the admin role.

Every mutating action writes an audit_log row in the same transaction.
"""

from __future__ import annotations

from datetime import datetime
from uuid import UUID

from fastapi import APIRouter, Depends, Query
from fastapi.responses import Response
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.dependencies import get_current_admin
from app.models.user import User
from app.schemas.admin import (
    AuditLogEntry,
    DeactivateRequest,
    MatchActionRequest,
    MatchDetail,
    MatchSummary,
    ModerationRequest,
    PaginatedAuditLogs,
    PaginatedMatches,
    PaginatedReports,
    PaginatedUsers,
    ReportDetail,
    ReportSummary,
    RoleChangeRequest,
    StatsResponse,
    StatusChangeRequest,
    SystemInfoResponse,
    UserDetailResponse,
    UserSummary,
)
from app.services.admin import (
    admin_change_report_status,
    admin_confirm_match,
    admin_deactivate_user,
    admin_delete_report,
    admin_get_match,
    admin_get_report,
    admin_get_user,
    admin_get_user_activity,
    admin_list_audit_logs,
    admin_list_matches,
    admin_list_reports,
    admin_list_users,
    admin_reactivate_user,
    admin_reject_match,
    admin_set_moderation,
    admin_set_user_role,
    build_audit_csv,
    get_system_info,
    get_system_stats,
)

router = APIRouter(prefix="/admin", tags=["admin"])

# ---------------------------------------------------------------------------
# Stats
# ---------------------------------------------------------------------------


@router.get("/stats", response_model=StatsResponse, summary="Dashboard statistics")
async def stats_endpoint(
    admin: User = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db),
):
    data = await get_system_stats(db)
    return StatsResponse(**data)


# ---------------------------------------------------------------------------
# System info
# ---------------------------------------------------------------------------


@router.get("/system", response_model=SystemInfoResponse, summary="Read-only system info")
async def system_info_endpoint(
    admin: User = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db),
):
    info = await get_system_info(db)
    return SystemInfoResponse(**info)


# ---------------------------------------------------------------------------
# Reports
# ---------------------------------------------------------------------------


@router.get("/reports", response_model=PaginatedReports, summary="Admin: list reports")
async def admin_reports_list(
    type: str | None = Query(default=None),
    status: str | None = Query(default=None),
    category: str | None = Query(default=None),
    moderation_state: str | None = Query(default=None),
    date_from: datetime | None = Query(default=None),
    date_to: datetime | None = Query(default=None),
    q: str | None = Query(default=None, description="Text search on name/description/location"),
    page: int = Query(default=1, ge=1),
    limit: int = Query(default=20, ge=1, le=100),
    admin: User = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db),
):
    items, total, total_pages = await admin_list_reports(
        db,
        type_filter=type,
        status_filter=status,
        category_filter=category,
        moderation_filter=moderation_state,
        date_from=date_from,
        date_to=date_to,
        q=q,
        page=page,
        limit=limit,
    )
    return PaginatedReports(
        items=[ReportSummary.model_validate(r) for r in items],
        total=total,
        page=page,
        limit=limit,
        total_pages=total_pages,
    )


@router.get("/reports/{report_id}", response_model=ReportDetail, summary="Admin: get report detail")
async def admin_report_detail(
    report_id: UUID,
    admin: User = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db),
):
    report = await admin_get_report(db, report_id)
    return ReportDetail.model_validate(report)


@router.patch(
    "/reports/{report_id}/moderation",
    response_model=ReportDetail,
    summary="Admin: set moderation state (hide/flag/duplicate/restore)",
)
async def admin_report_moderation(
    report_id: UUID,
    body: ModerationRequest,
    admin: User = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db),
):
    report = await admin_set_moderation(
        db, actor=admin, report_id=report_id, new_state=body.state, reason=body.reason
    )
    return ReportDetail.model_validate(report)


@router.patch(
    "/reports/{report_id}/status",
    response_model=ReportDetail,
    summary="Admin: change report status (reason REQUIRED)",
)
async def admin_report_status(
    report_id: UUID,
    body: StatusChangeRequest,
    admin: User = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db),
):
    report = await admin_change_report_status(
        db, actor=admin, report_id=report_id, new_status=body.status, reason=body.reason
    )
    return ReportDetail.model_validate(report)


@router.delete(
    "/reports/{report_id}",
    status_code=204,
    summary="Admin: permanently delete a report",
)
async def admin_report_delete(
    report_id: UUID,
    admin: User = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db),
):
    await admin_delete_report(db, actor=admin, report_id=report_id)


# ---------------------------------------------------------------------------
# Matches
# ---------------------------------------------------------------------------


@router.get("/matches", response_model=PaginatedMatches, summary="Admin: list all matches")
async def admin_matches_list(
    status: str | None = Query(default=None),
    min_score: float | None = Query(default=None),
    max_score: float | None = Query(default=None),
    page: int = Query(default=1, ge=1),
    limit: int = Query(default=20, ge=1, le=100),
    admin: User = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db),
):
    items, total, total_pages = await admin_list_matches(
        db,
        status_filter=status,
        min_score=min_score,
        max_score=max_score,
        page=page,
        limit=limit,
    )
    return PaginatedMatches(
        items=[MatchSummary.model_validate(m) for m in items],
        total=total,
        page=page,
        limit=limit,
        total_pages=total_pages,
    )


@router.get("/matches/{match_id}", response_model=MatchDetail, summary="Admin: get match with both reports")
async def admin_match_detail(
    match_id: UUID,
    admin: User = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db),
):
    match = await admin_get_match(db, match_id)
    return MatchDetail(
        id=match.id,
        score=match.score,
        text_score=match.text_score,
        status=match.status,
        created_at=match.created_at,
        updated_at=match.updated_at,
        lost_report=match.lost_report,
        found_report=match.found_report,
        conversation_id=match.conversation.id if match.conversation else None,
    )


@router.post(
    "/matches/{match_id}/confirm",
    response_model=MatchDetail,
    summary="Admin: confirm a match (reason REQUIRED)",
)
async def admin_match_confirm(
    match_id: UUID,
    body: MatchActionRequest,
    admin: User = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db),
):
    match = await admin_confirm_match(db, actor=admin, match_id=match_id, reason=body.reason)
    return MatchDetail(
        id=match.id,
        score=match.score,
        text_score=match.text_score,
        status=match.status,
        created_at=match.created_at,
        updated_at=match.updated_at,
        lost_report=match.lost_report,
        found_report=match.found_report,
        conversation_id=match.conversation.id if match.conversation else None,
    )


@router.post(
    "/matches/{match_id}/reject",
    response_model=MatchDetail,
    summary="Admin: reject a match (reason REQUIRED)",
)
async def admin_match_reject(
    match_id: UUID,
    body: MatchActionRequest,
    admin: User = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db),
):
    match = await admin_reject_match(db, actor=admin, match_id=match_id, reason=body.reason)
    return MatchDetail(
        id=match.id,
        score=match.score,
        text_score=match.text_score,
        status=match.status,
        created_at=match.created_at,
        updated_at=match.updated_at,
        lost_report=match.lost_report,
        found_report=match.found_report,
        conversation_id=match.conversation.id if match.conversation else None,
    )


# ---------------------------------------------------------------------------
# Users
# ---------------------------------------------------------------------------


@router.get("/users", response_model=PaginatedUsers, summary="Admin: searchable paginated user list")
async def admin_users_list(
    q: str | None = Query(default=None),
    role: str | None = Query(default=None),
    is_active: bool | None = Query(default=None),
    page: int = Query(default=1, ge=1),
    limit: int = Query(default=20, ge=1, le=100),
    admin: User = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db),
):
    items, total, total_pages = await admin_list_users(
        db, q=q, role_filter=role, is_active=is_active, page=page, limit=limit
    )
    return PaginatedUsers(
        items=[UserSummary.model_validate(u) for u in items],
        total=total,
        page=page,
        limit=limit,
        total_pages=total_pages,
    )


@router.get("/users/{user_id}", response_model=UserDetailResponse, summary="Admin: view user profile and activity")
async def admin_user_detail(
    user_id: UUID,
    admin: User = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db),
):
    user = await admin_get_user(db, user_id)
    activity = await admin_get_user_activity(db, user_id)
    from app.schemas.admin import AuditLogBrief, NotificationSummary, ReportSummary as RS
    return UserDetailResponse(
        id=user.id,
        email=user.email,
        full_name=user.full_name,
        phone=user.phone,
        bio=user.bio,
        avatar_url=user.avatar_url,
        role=user.role,
        preferred_language=user.preferred_language,
        is_active=user.is_active,
        email_verified=user.email_verified,
        email_notifications_enabled=user.email_notifications_enabled,
        created_at=user.created_at,
        recent_reports=[RS.model_validate(r) for r in activity["reports"]],
        recent_notifications=[NotificationSummary.model_validate(n) for n in activity["notifications"]],
        recent_audit_actions=[AuditLogBrief.model_validate(a) for a in activity["audit_entries"]],
    )


@router.patch(
    "/users/{user_id}/deactivate",
    response_model=UserSummary,
    summary="Admin: deactivate user (invalidates all sessions)",
)
async def admin_user_deactivate(
    user_id: UUID,
    body: DeactivateRequest = DeactivateRequest(),
    admin: User = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db),
):
    user = await admin_deactivate_user(db, actor=admin, user_id=user_id, reason=body.reason)
    return UserSummary.model_validate(user)


@router.patch(
    "/users/{user_id}/reactivate",
    response_model=UserSummary,
    summary="Admin: reactivate a deactivated user",
)
async def admin_user_reactivate(
    user_id: UUID,
    admin: User = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db),
):
    user = await admin_reactivate_user(db, actor=admin, user_id=user_id)
    return UserSummary.model_validate(user)


@router.patch(
    "/users/{user_id}/role",
    response_model=UserSummary,
    summary="Admin: promote or demote user role",
)
async def admin_user_role(
    user_id: UUID,
    body: RoleChangeRequest,
    admin: User = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db),
):
    user = await admin_set_user_role(
        db, actor=admin, user_id=user_id, new_role=body.role, reason=body.reason
    )
    return UserSummary.model_validate(user)


# ---------------------------------------------------------------------------
# Audit logs
# ---------------------------------------------------------------------------


@router.get("/audit-logs", response_model=PaginatedAuditLogs, summary="Admin: list audit logs with filters")
async def admin_audit_logs_list(
    actor_id: UUID | None = Query(default=None),
    action: str | None = Query(default=None),
    entity_type: str | None = Query(default=None),
    date_from: datetime | None = Query(default=None),
    date_to: datetime | None = Query(default=None),
    page: int = Query(default=1, ge=1),
    limit: int = Query(default=50, ge=1, le=200),
    admin: User = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db),
):
    items, total, total_pages = await admin_list_audit_logs(
        db,
        actor_id=actor_id,
        action_filter=action,
        entity_type_filter=entity_type,
        date_from=date_from,
        date_to=date_to,
        page=page,
        limit=limit,
    )
    return PaginatedAuditLogs(
        items=[AuditLogEntry.model_validate(log) for log in items],
        total=total,
        page=page,
        limit=limit,
        total_pages=total_pages,
    )


@router.get(
    "/audit-logs/export",
    summary="Admin: export audit logs as CSV (formula-safe)",
    response_class=Response,
)
async def admin_audit_logs_export(
    actor_id: UUID | None = Query(default=None),
    action: str | None = Query(default=None),
    entity_type: str | None = Query(default=None),
    date_from: datetime | None = Query(default=None),
    date_to: datetime | None = Query(default=None),
    admin: User = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db),
):
    # Export all matching rows (up to 10,000)
    items, _, _ = await admin_list_audit_logs(
        db,
        actor_id=actor_id,
        action_filter=action,
        entity_type_filter=entity_type,
        date_from=date_from,
        date_to=date_to,
        page=1,
        limit=10_000,
    )
    csv_content = build_audit_csv(items)
    return Response(
        content=csv_content,
        media_type="text/csv",
        headers={"Content-Disposition": "attachment; filename=audit_logs.csv"},
    )
