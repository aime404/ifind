"""Admin service — business logic for the admin panel."""

from __future__ import annotations

import csv
import io
import math
from datetime import UTC, datetime, timedelta
from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy import func, or_, select, update
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.config import settings
from app.models.audit_log import AuditLog
from app.models.match import Match, MatchStatus
from app.models.notification import Notification
from app.models.report import ModerationState, Report, ReportStatus
from app.models.user import User, UserRole
from app.services.audit import write_audit_log

# ---------------------------------------------------------------------------
# Stats
# ---------------------------------------------------------------------------

async def get_system_stats(db: AsyncSession) -> dict:
    """Aggregate dashboard stats for admins."""
    # Totals
    total_users = (await db.execute(select(func.count()).select_from(User).where(User.deleted_at.is_(None)))).scalar() or 0

    # Reports by type and status
    type_status_rows = (
        await db.execute(
            select(Report.type, Report.status, func.count().label("n"))
            .group_by(Report.type, Report.status)
        )
    ).all()
    reports_by_type: dict[str, dict[str, int]] = {}
    for row in type_status_rows:
        reports_by_type.setdefault(row.type, {})[row.status] = row.n

    # Active matches
    active_matches = (
        await db.execute(
            select(func.count()).select_from(Match).where(
                Match.status.in_([MatchStatus.PENDING.value, MatchStatus.CONFIRMED.value])
            )
        )
    ).scalar() or 0

    # Resolved rate
    total_reports = (await db.execute(select(func.count()).select_from(Report))).scalar() or 0
    resolved_reports = (
        await db.execute(
            select(func.count()).select_from(Report).where(Report.status == ReportStatus.RESOLVED.value)
        )
    ).scalar() or 0
    resolved_rate = round(resolved_reports / total_reports, 4) if total_reports else 0.0

    # New reports in last 7 days
    since_7d = datetime.now(UTC) - timedelta(days=7)
    new_last_7d = (
        await db.execute(
            select(func.count()).select_from(Report).where(Report.created_at >= since_7d)
        )
    ).scalar() or 0

    # Time series: reports per day for last 30 days
    since_30d = datetime.now(UTC) - timedelta(days=30)
    daily_rows = (
        await db.execute(
            select(func.date(Report.created_at).label("day"), func.count().label("n"))
            .where(Report.created_at >= since_30d)
            .group_by(func.date(Report.created_at))
            .order_by(func.date(Report.created_at))
        )
    ).all()
    reports_per_day = [{"date": str(r.day), "count": r.n} for r in daily_rows]

    # Reports by category
    cat_rows = (
        await db.execute(
            select(Report.category, func.count().label("n")).group_by(Report.category)
        )
    ).all()
    reports_by_category = {r.category: r.n for r in cat_rows}

    # Match outcomes
    outcome_rows = (
        await db.execute(
            select(Match.status, func.count().label("n")).group_by(Match.status)
        )
    ).all()
    match_outcomes = {r.status: r.n for r in outcome_rows}

    return {
        "total_users": total_users,
        "reports_by_type": reports_by_type,
        "active_matches": active_matches,
        "resolved_rate": resolved_rate,
        "new_reports_last_7_days": new_last_7d,
        "reports_per_day": reports_per_day,
        "reports_by_category": reports_by_category,
        "match_outcomes": match_outcomes,
    }


# ---------------------------------------------------------------------------
# Admin: Reports
# ---------------------------------------------------------------------------

async def admin_list_reports(
    db: AsyncSession,
    *,
    type_filter: str | None = None,
    status_filter: str | None = None,
    category_filter: str | None = None,
    moderation_filter: str | None = None,
    date_from: datetime | None = None,
    date_to: datetime | None = None,
    q: str | None = None,
    page: int = 1,
    limit: int = 20,
) -> tuple[list[Report], int, int]:
    page = max(1, page)
    limit = max(1, min(100, limit))
    offset = (page - 1) * limit

    stmt = select(Report).options(selectinload(Report.user))
    if type_filter:
        stmt = stmt.where(Report.type == type_filter)
    if status_filter:
        stmt = stmt.where(Report.status == status_filter)
    if category_filter:
        stmt = stmt.where(Report.category == category_filter)
    if moderation_filter:
        stmt = stmt.where(Report.moderation_state == moderation_filter)
    if date_from:
        stmt = stmt.where(Report.created_at >= date_from)
    if date_to:
        stmt = stmt.where(Report.created_at <= date_to)
    if q:
        term = f"%{q}%"
        stmt = stmt.where(
            or_(Report.name.ilike(term), Report.description.ilike(term), Report.location.ilike(term))
        )

    count_stmt = select(func.count()).select_from(stmt.subquery())
    total = (await db.execute(count_stmt)).scalar() or 0
    total_pages = math.ceil(total / limit) if total else 0

    items_stmt = stmt.order_by(Report.created_at.desc()).offset(offset).limit(limit)
    items = list((await db.execute(items_stmt)).scalars().all())
    return items, total, total_pages


async def admin_get_report(db: AsyncSession, report_id: UUID) -> Report:
    stmt = select(Report).options(selectinload(Report.user)).where(Report.id == report_id)
    report = (await db.execute(stmt)).scalar_one_or_none()
    if not report:
        raise HTTPException(status_code=404, detail="REPORT_NOT_FOUND")
    return report


async def admin_set_moderation(
    db: AsyncSession,
    *,
    actor: User,
    report_id: UUID,
    new_state: str,
    reason: str | None = None,
) -> Report:
    report = await admin_get_report(db, report_id)
    before = {"moderation_state": report.moderation_state}
    report.moderation_state = new_state
    after = {"moderation_state": new_state}
    await write_audit_log(
        db,
        actor_id=actor.id,
        action=f"report.moderation.{new_state}",
        entity_type="report",
        entity_id=report.id,
        reason=reason,
        before=before,
        after=after,
    )
    await db.commit()
    await db.refresh(report)
    return report


async def admin_change_report_status(
    db: AsyncSession,
    *,
    actor: User,
    report_id: UUID,
    new_status: str,
    reason: str,
) -> Report:
    """Change report status. Reason is REQUIRED."""
    if not reason or not reason.strip():
        raise HTTPException(status_code=422, detail="REASON_REQUIRED")
    report = await admin_get_report(db, report_id)
    before = {"status": report.status}
    report.status = new_status
    after = {"status": new_status}
    await write_audit_log(
        db,
        actor_id=actor.id,
        action="report.admin_status_change",
        entity_type="report",
        entity_id=report.id,
        reason=reason,
        before=before,
        after=after,
    )
    if before["status"] != ReportStatus.RESOLVED.value and new_status == ReportStatus.RESOLVED.value:
        from app.services.report import resolve_confirmed_counterparts

        await resolve_confirmed_counterparts(
            db,
            report=report,
            actor=actor,
            reason=reason,
            action_name="report.admin_status_change",
        )
    await db.commit()
    await db.refresh(report)
    return report


async def admin_delete_report(
    db: AsyncSession,
    *,
    actor: User,
    report_id: UUID,
    reason: str | None = None,
) -> None:
    report = await admin_get_report(db, report_id)
    await write_audit_log(
        db,
        actor_id=actor.id,
        action="report.deleted",
        entity_type="report",
        entity_id=report.id,
        reason=reason,
        before={"name": report.name, "status": report.status},
    )
    from app.services.report import purge_report_and_dependencies
    await purge_report_and_dependencies(db, report)
    await db.commit()


# ---------------------------------------------------------------------------
# Admin: Matches
# ---------------------------------------------------------------------------

async def admin_list_matches(
    db: AsyncSession,
    *,
    status_filter: str | None = None,
    min_score: float | None = None,
    max_score: float | None = None,
    page: int = 1,
    limit: int = 20,
) -> tuple[list[Match], int, int]:
    page = max(1, page)
    limit = max(1, min(100, limit))
    offset = (page - 1) * limit

    stmt = select(Match).options(
        selectinload(Match.lost_report).selectinload(Report.user),
        selectinload(Match.found_report).selectinload(Report.user),
        selectinload(Match.conversation),
    )
    if status_filter:
        stmt = stmt.where(Match.status == status_filter)
    if min_score is not None:
        stmt = stmt.where(Match.score >= min_score)
    if max_score is not None:
        stmt = stmt.where(Match.score <= max_score)

    count_stmt = select(func.count()).select_from(stmt.subquery())
    total = (await db.execute(count_stmt)).scalar() or 0
    total_pages = math.ceil(total / limit) if total else 0

    items_stmt = stmt.order_by(Match.created_at.desc()).offset(offset).limit(limit)
    items = list((await db.execute(items_stmt)).scalars().all())
    return items, total, total_pages


async def admin_get_match(db: AsyncSession, match_id: UUID) -> Match:
    stmt = (
        select(Match)
        .options(
            selectinload(Match.lost_report).selectinload(Report.user),
            selectinload(Match.found_report).selectinload(Report.user),
            selectinload(Match.conversation),
        )
        .where(Match.id == match_id)
    )
    match = (await db.execute(stmt)).scalar_one_or_none()
    if not match:
        raise HTTPException(status_code=404, detail="MATCH_NOT_FOUND")
    return match


async def admin_confirm_match(
    db: AsyncSession,
    *,
    actor: User,
    match_id: UUID,
    reason: str,
) -> Match:
    if not reason or not reason.strip():
        raise HTTPException(status_code=422, detail="REASON_REQUIRED")
    match = await admin_get_match(db, match_id)
    if match.status != MatchStatus.PENDING.value:
        raise HTTPException(status_code=400, detail="MATCH_NOT_PENDING")
    before = {"status": match.status}
    match.status = MatchStatus.CONFIRMED.value
    await write_audit_log(
        db,
        actor_id=actor.id,
        action="match.admin_confirmed",
        entity_type="match",
        entity_id=match.id,
        reason=reason,
        before=before,
        after={"status": match.status},
    )
    await db.commit()
    await db.refresh(match)
    return match


async def admin_reject_match(
    db: AsyncSession,
    *,
    actor: User,
    match_id: UUID,
    reason: str,
) -> Match:
    if not reason or not reason.strip():
        raise HTTPException(status_code=422, detail="REASON_REQUIRED")
    match = await admin_get_match(db, match_id)
    if match.status == MatchStatus.REJECTED.value:
        return match
    before = {"status": match.status}
    match.status = MatchStatus.REJECTED.value
    await write_audit_log(
        db,
        actor_id=actor.id,
        action="match.admin_rejected",
        entity_type="match",
        entity_id=match.id,
        reason=reason,
        before=before,
        after={"status": match.status},
    )
    await db.commit()
    await db.refresh(match)
    return match


# ---------------------------------------------------------------------------
# Admin: Users
# ---------------------------------------------------------------------------

async def admin_list_users(
    db: AsyncSession,
    *,
    q: str | None = None,
    role_filter: str | None = None,
    is_active: bool | None = None,
    page: int = 1,
    limit: int = 20,
) -> tuple[list[User], int, int]:
    page = max(1, page)
    limit = max(1, min(100, limit))
    offset = (page - 1) * limit

    stmt = select(User).where(User.deleted_at.is_(None))
    if q:
        term = f"%{q}%"
        stmt = stmt.where(or_(User.full_name.ilike(term), User.email.ilike(term)))
    if role_filter:
        stmt = stmt.where(User.role == role_filter)
    if is_active is not None:
        stmt = stmt.where(User.is_active == is_active)

    count_stmt = select(func.count()).select_from(stmt.subquery())
    total = (await db.execute(count_stmt)).scalar() or 0
    total_pages = math.ceil(total / limit) if total else 0

    items_stmt = stmt.order_by(User.created_at.desc()).offset(offset).limit(limit)
    items = list((await db.execute(items_stmt)).scalars().all())
    return items, total, total_pages


async def admin_get_user(db: AsyncSession, user_id: UUID) -> User:
    user = (await db.execute(select(User).where(User.id == user_id))).scalar_one_or_none()
    if not user or user.deleted_at is not None:
        raise HTTPException(status_code=404, detail="USER_NOT_FOUND")
    return user


async def _count_admins(db: AsyncSession) -> int:
    return (
        await db.execute(
            select(func.count()).select_from(User).where(
                User.role == UserRole.ADMIN.value,
                User.deleted_at.is_(None),
                User.is_active == True,
            )
        )
    ).scalar() or 0


async def admin_deactivate_user(
    db: AsyncSession,
    *,
    actor: User,
    user_id: UUID,
    reason: str | None = None,
) -> User:
    if actor.id == user_id:
        raise HTTPException(status_code=400, detail="CANNOT_DEACTIVATE_SELF")
    target = (await db.execute(select(User).where(User.id == user_id))).scalar_one_or_none()
    if not target:
        raise HTTPException(status_code=404, detail="USER_NOT_FOUND")
    if target.deleted_at is not None:
        raise HTTPException(status_code=400, detail="CANNOT_DEACTIVATE_DELETED_USER")
    # Last active admin guard
    if target.role == UserRole.ADMIN.value and target.is_active:
        admin_count = await _count_admins(db)
        if admin_count <= 1:
            raise HTTPException(status_code=400, detail="CANNOT_DEACTIVATE_LAST_ADMIN")
    before = {"is_active": target.is_active, "token_version": target.token_version}
    target.is_active = False
    target.token_version += 1  # invalidate all sessions
    await write_audit_log(
        db,
        actor_id=actor.id,
        action="user.deactivated",
        entity_type="user",
        entity_id=target.id,
        reason=reason,
        before=before,
        after={"is_active": False, "token_version": target.token_version},
    )
    await db.commit()
    await db.refresh(target)
    return target


async def admin_reactivate_user(
    db: AsyncSession,
    *,
    actor: User,
    user_id: UUID,
    reason: str | None = None,
) -> User:
    target = (await db.execute(select(User).where(User.id == user_id))).scalar_one_or_none()
    if not target:
        raise HTTPException(status_code=404, detail="USER_NOT_FOUND")
    if target.deleted_at is not None:
        raise HTTPException(status_code=400, detail="CANNOT_REACTIVATE_DELETED_USER")
    before = {"is_active": target.is_active}
    target.is_active = True
    await write_audit_log(
        db,
        actor_id=actor.id,
        action="user.reactivated",
        entity_type="user",
        entity_id=target.id,
        reason=reason,
        before=before,
        after={"is_active": True},
    )
    await db.commit()
    await db.refresh(target)
    return target


async def admin_set_user_role(
    db: AsyncSession,
    *,
    actor: User,
    user_id: UUID,
    new_role: str,
    reason: str | None = None,
) -> User:
    if actor.id == user_id:
        raise HTTPException(status_code=400, detail="CANNOT_CHANGE_OWN_ROLE")
    target = (await db.execute(select(User).where(User.id == user_id))).scalar_one_or_none()
    if not target:
        raise HTTPException(status_code=404, detail="USER_NOT_FOUND")
    if target.deleted_at is not None:
        raise HTTPException(status_code=400, detail="CANNOT_CHANGE_ROLE_OF_DELETED_USER")
    # Last admin demotion guard
    if target.role == UserRole.ADMIN.value and new_role != UserRole.ADMIN.value:
        admin_count = await _count_admins(db)
        if admin_count <= 1:
            raise HTTPException(status_code=400, detail="CANNOT_DEMOTE_LAST_ADMIN")
    before = {"role": target.role}
    target.role = new_role
    # Increment token_version on demotion so revoked privileges take effect
    if new_role != UserRole.ADMIN.value and before["role"] == UserRole.ADMIN.value:
        target.token_version += 1
    await write_audit_log(
        db,
        actor_id=actor.id,
        action="user.role_changed",
        entity_type="user",
        entity_id=target.id,
        reason=reason,
        before=before,
        after={"role": new_role},
    )
    await db.commit()
    await db.refresh(target)
    return target


async def admin_get_user_activity(db: AsyncSession, user_id: UUID) -> dict:
    """Return summary of a user's reports, notifications, and audit entries."""
    # Reports
    reports_stmt = select(Report).where(Report.user_id == user_id).order_by(Report.created_at.desc()).limit(10)
    reports = list((await db.execute(reports_stmt)).scalars().all())

    # Notifications (last 10)
    notif_stmt = (
        select(Notification)
        .where(Notification.user_id == user_id)
        .order_by(Notification.created_at.desc())
        .limit(10)
    )
    notifications = list((await db.execute(notif_stmt)).scalars().all())

    # Audit logs where actor = user (last 10)
    audit_stmt = (
        select(AuditLog)
        .where(AuditLog.actor_id == user_id)
        .order_by(AuditLog.created_at.desc())
        .limit(10)
    )
    audit_entries = list((await db.execute(audit_stmt)).scalars().all())

    return {
        "reports": reports,
        "notifications": notifications,
        "audit_entries": audit_entries,
    }


# ---------------------------------------------------------------------------
# Admin: Audit logs
# ---------------------------------------------------------------------------

async def admin_list_audit_logs(
    db: AsyncSession,
    *,
    actor_id: UUID | None = None,
    action_filter: str | None = None,
    entity_type_filter: str | None = None,
    date_from: datetime | None = None,
    date_to: datetime | None = None,
    page: int = 1,
    limit: int = 50,
) -> tuple[list[AuditLog], int, int]:
    page = max(1, page)
    limit = max(1, min(200, limit))
    offset = (page - 1) * limit

    stmt = select(AuditLog)
    if actor_id:
        stmt = stmt.where(AuditLog.actor_id == actor_id)
    if action_filter:
        stmt = stmt.where(AuditLog.action.ilike(f"%{action_filter}%"))
    if entity_type_filter:
        stmt = stmt.where(AuditLog.entity_type == entity_type_filter)
    if date_from:
        stmt = stmt.where(AuditLog.created_at >= date_from)
    if date_to:
        stmt = stmt.where(AuditLog.created_at <= date_to)

    count_stmt = select(func.count()).select_from(stmt.subquery())
    total = (await db.execute(count_stmt)).scalar() or 0
    total_pages = math.ceil(total / limit) if total else 0

    items_stmt = stmt.order_by(AuditLog.created_at.desc()).offset(offset).limit(limit)
    items = list((await db.execute(items_stmt)).scalars().all())
    return items, total, total_pages


def _csv_cell(value: object) -> str:
    """Sanitize a CSV cell: convert to str and neutralize formula injection."""
    s = "" if value is None else str(value)
    # Neutralize formula injection: prefix with single quote if starts with =, +, -, @, TAB, CR
    if s and s[0] in ("=", "+", "-", "@", "\t", "\r"):
        s = "'" + s
    return s


def build_audit_csv(logs: list[AuditLog]) -> str:
    """Render audit logs as a CSV string with formula-safe cells."""
    output = io.StringIO()
    writer = csv.writer(output, quoting=csv.QUOTE_ALL)
    writer.writerow(["id", "actor_id", "action", "entity_type", "entity_id", "reason", "before", "after", "created_at"])
    for log in logs:
        writer.writerow([
            _csv_cell(log.id),
            _csv_cell(log.actor_id),
            _csv_cell(log.action),
            _csv_cell(log.entity_type),
            _csv_cell(log.entity_id),
            _csv_cell(log.reason),
            _csv_cell(log.before),
            _csv_cell(log.after),
            _csv_cell(log.created_at),
        ])
    return output.getvalue()


# ---------------------------------------------------------------------------
# Admin: System info
# ---------------------------------------------------------------------------

async def get_system_info(db: AsyncSession) -> dict:
    """Return read-only system configuration summary (never credential values)."""
    from app.config import settings as s  # local import to avoid circular

    total_notifs = (await db.execute(select(func.count()).select_from(Notification))).scalar() or 0
    unread_notifs = (
        await db.execute(
            select(func.count()).select_from(Notification).where(Notification.is_read.is_(False))
        )
    ).scalar() or 0
    email_sent_notifs = (
        await db.execute(
            select(func.count()).select_from(Notification).where(Notification.email_sent.is_(True))
        )
    ).scalar() or 0

    return {
        "match_threshold": s.MATCH_STRONG_THRESHOLD,
        "notification_counts": {
            "total": total_notifs,
            "unread": unread_notifs,
            "email_sent": email_sent_notifs,
        },
        "smtp_configured": bool(s.SMTP_APP_PASSWORD),
        "cors_origins": s.cors_origins_list,
    }

