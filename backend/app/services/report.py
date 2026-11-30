"""Report service — CRUD, filtering, status rules, and audit logging."""

import math
from datetime import date
from typing import Any
from uuid import UUID

from fastapi import BackgroundTasks, HTTPException, UploadFile, status
from sqlalchemy import delete, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.models.match import Match, MatchStatus
from app.models.report import ModerationState, Report, ReportCategory, ReportStatus, ReportType
from app.models.user import User, UserRole
from app.schemas.report import ReportCreate, ReportUpdate
from app.services.audit import write_audit_log
from app.services.cloudinary import delete_image, upload_image, validate_image_file


def _report_to_dict(report: Report) -> dict[str, Any]:
    """Helper to convert report state to a serializable dictionary for audit logs."""
    return {
        "id": str(report.id),
        "user_id": str(report.user_id),
        "type": str(report.type),
        "name": report.name,
        "description": report.description,
        "category": str(report.category),
        "location": report.location,
        "event_date": report.event_date.isoformat(),
        "image_url": report.image_url,
        "image_public_id": report.image_public_id,
        "status": str(report.status),
        "moderation_state": str(report.moderation_state),
    }


async def create_report(
    db: AsyncSession,
    *,
    user: User,
    data: ReportCreate,
    file: UploadFile | None = None,
    background_tasks: BackgroundTasks | None = None,
) -> Report:
    """Create a new lost or found report and evaluate matching against candidates."""
    image_url: str | None = None
    image_public_id: str | None = None

    if file and file.filename:
        file_bytes = await validate_image_file(file)
        upload_result = upload_image(file_bytes, folder="ifind/reports")
        image_url = upload_result["url"]
        image_public_id = upload_result["public_id"]

    report = Report(
        user_id=user.id,
        type=data.type.value if hasattr(data.type, "value") else str(data.type),
        name=data.name.strip(),
        description=data.description.strip(),
        category=data.category.value if hasattr(data.category, "value") else str(data.category),
        location=data.location.strip(),
        event_date=data.event_date,
        image_url=image_url,
        image_public_id=image_public_id,
        status=ReportStatus.SUBMITTED.value,
        moderation_state=ModerationState.VISIBLE.value,
    )
    db.add(report)
    await db.flush()

    await write_audit_log(
        db,
        actor_id=user.id,
        action="report.created",
        entity_type="report",
        entity_id=report.id,
        after=_report_to_dict(report),
    )

    await db.commit()
    await db.refresh(report)

    # Trigger smart matching against existing active candidates of opposite type
    try:
        from app.services.matching import find_and_create_matches
        await find_and_create_matches(db, report=report, background_tasks=background_tasks)
    except Exception as e:
        # Never break report creation if matching experiences an unexpected issue
        import logging
        logging.getLogger("ifind.matching").warning("Matching trigger failed on create: %s", e)

    # Re-query with eager-loaded user for response
    return await get_report_by_id(db, report.id, current_user=user)


async def get_report_by_id(
    db: AsyncSession,
    report_id: UUID,
    *,
    current_user: User | None = None,
) -> Report:
    """Fetch a single report by ID, checking visibility permissions."""
    stmt = (
        select(Report)
        .options(selectinload(Report.user))
        .where(Report.id == report_id)
    )
    result = await db.execute(stmt)
    report = result.scalar_one_or_none()

    if report is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="REPORT_NOT_FOUND",
        )

    # If hidden or deleted, only owner or admin can view
    is_owner = current_user is not None and current_user.id == report.user_id
    is_admin = current_user is not None and current_user.role == UserRole.ADMIN.value
    if report.moderation_state != ModerationState.VISIBLE.value and not (is_owner or is_admin):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="REPORT_NOT_FOUND",
        )

    return report


async def list_reports(
    db: AsyncSession,
    *,
    report_type: ReportType | None = None,
    category: ReportCategory | None = None,
    report_status: ReportStatus | None = None,
    date_from: date | None = None,
    date_to: date | None = None,
    search: str | None = None,
    sort: str = "newest",
    page: int = 1,
    limit: int = 20,
) -> tuple[list[Report], int, int]:
    """Search and filter public visible reports with pagination.

    Returns (reports, total_count, total_pages).
    ``sort`` accepts ``newest`` (default) or ``oldest``.
    """
    page = max(1, page)
    limit = max(1, min(100, limit))
    offset = (page - 1) * limit

    base_query = select(Report).where(Report.moderation_state == ModerationState.VISIBLE.value)

    if report_type:
        val = report_type.value if hasattr(report_type, "value") else str(report_type)
        base_query = base_query.where(Report.type == val)

    if category:
        val = category.value if hasattr(category, "value") else str(category)
        base_query = base_query.where(Report.category == val)

    if report_status:
        val = report_status.value if hasattr(report_status, "value") else str(report_status)
        base_query = base_query.where(Report.status == val)

    if date_from:
        base_query = base_query.where(Report.event_date >= date_from)

    if date_to:
        base_query = base_query.where(Report.event_date <= date_to)

    if search and search.strip():
        term = f"%{search.strip()}%"
        base_query = base_query.where(
            or_(
                Report.name.ilike(term),
                Report.description.ilike(term),
                Report.location.ilike(term),
            )
        )

    # Count total
    count_stmt = select(func.count()).select_from(base_query.subquery())
    total_count = (await db.execute(count_stmt)).scalar() or 0
    total_pages = math.ceil(total_count / limit) if total_count > 0 else 0

    # Determine sort order
    order_col = Report.created_at.asc() if sort == "oldest" else Report.created_at.desc()

    # Fetch items with eager-loaded user
    items_stmt = (
        base_query.options(selectinload(Report.user))
        .order_by(order_col)
        .offset(offset)
        .limit(limit)
    )
    items_res = await db.execute(items_stmt)
    reports = list(items_res.scalars().all())

    return reports, total_count, total_pages


async def list_my_reports(
    db: AsyncSession,
    *,
    user_id: UUID,
    report_type: ReportType | None = None,
    report_status: ReportStatus | None = None,
    page: int = 1,
    limit: int = 20,
) -> tuple[list[Report], int, int]:
    """List reports created by the current user with status tracking."""
    page = max(1, page)
    limit = max(1, min(100, limit))
    offset = (page - 1) * limit

    base_query = select(Report).where(Report.user_id == user_id)

    if report_type:
        val = report_type.value if hasattr(report_type, "value") else str(report_type)
        base_query = base_query.where(Report.type == val)

    if report_status:
        val = report_status.value if hasattr(report_status, "value") else str(report_status)
        base_query = base_query.where(Report.status == val)

    count_stmt = select(func.count()).select_from(base_query.subquery())
    total_count = (await db.execute(count_stmt)).scalar() or 0
    total_pages = math.ceil(total_count / limit) if total_count > 0 else 0

    items_stmt = (
        base_query.options(selectinload(Report.user))
        .order_by(Report.created_at.desc())
        .offset(offset)
        .limit(limit)
    )
    items_res = await db.execute(items_stmt)
    reports = list(items_res.scalars().all())

    return reports, total_count, total_pages


async def check_confirmed_match_exists(db: AsyncSession, report_id: UUID) -> bool:
    """Check if the report is part of a confirmed match."""
    stmt = select(Match).where(
        or_(
            Match.lost_report_id == report_id,
            Match.found_report_id == report_id,
        ),
        Match.status == MatchStatus.CONFIRMED.value,
    )
    result = await db.execute(stmt)
    return result.scalar_one_or_none() is not None


async def update_report(
    db: AsyncSession,
    *,
    report_id: UUID,
    user: User,
    data: ReportUpdate,
    file: UploadFile | None = None,
    reason: str | None = None,
    background_tasks: BackgroundTasks | None = None,
) -> Report:
    """Update a report's details, photo, or status."""
    report = await get_report_by_id(db, report_id, current_user=user)

    is_owner = report.user_id == user.id
    is_admin = user.role == UserRole.ADMIN.value
    if not (is_owner or is_admin):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="PERMISSION_DENIED",
        )

    before_state = _report_to_dict(report)

    # Status transition rules
    if data.status is not None:
        new_status = data.status.value if hasattr(data.status, "value") else str(data.status)
        if not is_admin:
            # Normal users may ONLY transition to "resolved"
            if new_status in (ReportStatus.UNDER_REVIEW.value, ReportStatus.MATCHED.value):
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="STATUS_RESTRICTED_TO_SYSTEM_OR_ADMIN",
                )
            if new_status != ReportStatus.RESOLVED.value:
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="STATUS_CHANGE_NOT_PERMITTED",
                )
            if report.status != ReportStatus.RESOLVED.value:
                has_confirmed = await check_confirmed_match_exists(db, report.id)
                if not has_confirmed:
                    raise HTTPException(
                        status_code=status.HTTP_400_BAD_REQUEST,
                        detail="CANNOT_RESOLVE_WITHOUT_CONFIRMED_MATCH",
                    )
        report.status = new_status

    # Editable attributes
    if data.name is not None:
        report.name = data.name.strip()
    if data.description is not None:
        report.description = data.description.strip()
    if data.category is not None:
        report.category = (
            data.category.value if hasattr(data.category, "value") else str(data.category)
        )
    if data.location is not None:
        report.location = data.location.strip()
    if data.event_date is not None:
        report.event_date = data.event_date

    # Photo removal or replacement
    old_public_id = report.image_public_id
    if data.remove_image and not (file and file.filename):
        if old_public_id:
            delete_image(old_public_id)
        report.image_url = None
        report.image_public_id = None
    elif file and file.filename:
        file_bytes = await validate_image_file(file)
        if old_public_id:
            delete_image(old_public_id)
        upload_res = upload_image(file_bytes, folder="ifind/reports")
        report.image_url = upload_res["url"]
        report.image_public_id = upload_res["public_id"]

    after_state = _report_to_dict(report)

    action = (
        "report.status_changed"
        if before_state["status"] != after_state["status"]
        else "report.updated"
    )

    await write_audit_log(
        db,
        actor_id=user.id,
        action=action,
        entity_type="report",
        entity_id=report.id,
        reason=reason,
        before=before_state,
        after=after_state,
    )

    if before_state["status"] != ReportStatus.RESOLVED.value and after_state["status"] == ReportStatus.RESOLVED.value:
        await resolve_confirmed_counterparts(
            db,
            report=report,
            actor=user,
            reason=reason,
            action_name=action,
        )

    await db.commit()
    await db.refresh(report)

    # Trigger matching if report text or details were edited
    if any(x is not None for x in (data.name, data.description, data.category, data.location, data.event_date)):
        if report.status in (ReportStatus.SUBMITTED.value, ReportStatus.UNDER_REVIEW.value, ReportStatus.MATCHED.value):
            try:
                from app.services.matching import find_and_create_matches
                await find_and_create_matches(db, report=report, background_tasks=background_tasks)
            except Exception as e:
                import logging
                logging.getLogger("ifind.matching").warning("Matching trigger failed on update: %s", e)

    return await get_report_by_id(db, report.id, current_user=user)


async def resolve_confirmed_counterparts(
    db: AsyncSession,
    *,
    report: Report,
    actor: User,
    reason: str | None = None,
    action_name: str = "report.status_changed",
) -> None:
    """Resolve counterpart reports for all confirmed matches referencing `report`.

    Executed in the caller's database transaction prior to commit:
    - Transitions counterpart report status to 'resolved'.
    - Writes an audit log entry for the counterpart report.
    - Sends a 'report_resolved' in-app notification to the counterpart owner.
    - Leaves chat closed because `is_chat_closed` checks both reports resolved.
    """
    from app.services.notification import create_notification

    matches_stmt = select(Match).where(
        or_(
            Match.lost_report_id == report.id,
            Match.found_report_id == report.id,
        ),
        Match.status == MatchStatus.CONFIRMED.value,
    )
    confirmed_matches = list((await db.execute(matches_stmt)).scalars().all())
    for match in confirmed_matches:
        counterpart_id = (
            match.found_report_id if match.lost_report_id == report.id else match.lost_report_id
        )
        counterpart = (
            await db.execute(select(Report).where(Report.id == counterpart_id))
        ).scalar_one_or_none()
        if not counterpart:
            continue

        if counterpart.status != ReportStatus.RESOLVED.value:
            counterpart_before = _report_to_dict(counterpart)
            counterpart.status = ReportStatus.RESOLVED.value
            counterpart_after = _report_to_dict(counterpart)

            await write_audit_log(
                db,
                actor_id=actor.id,
                action=action_name,
                entity_type="report",
                entity_id=counterpart.id,
                reason=reason,
                before=counterpart_before,
                after=counterpart_after,
            )

        if counterpart.user_id != actor.id:
            await create_notification(
                db,
                user_id=counterpart.user_id,
                type="report_resolved",
                title_key="notification.report_resolved",
                payload={
                    "match_id": str(match.id),
                    "report_id": str(counterpart.id),
                    "other_report_id": str(report.id),
                    "report_name": counterpart.name,
                },
            )


async def _reset_counterpart_reports(
    db: AsyncSession,
    matches: list,
    deleted_report_id: "UUID",
) -> None:
    """For each active/pending/confirmed match referencing the deleted report:
    - Find the counterpart report (the one that is NOT being deleted).
    - If that counterpart has no other active matches remaining, reset it to 'submitted'.
    - Send the counterpart owner a 'match_cancelled' in-app notification.
    """
    from app.models.notification import Notification
    from app.services.notification import create_notification

    ACTIVE_STATUSES = (MatchStatus.PENDING.value, MatchStatus.CONFIRMED.value)

    for match in matches:
        if match.status not in ACTIVE_STATUSES:
            continue

        # Identify counterpart report id
        if match.lost_report_id == deleted_report_id:
            counterpart_id = match.found_report_id
        else:
            counterpart_id = match.lost_report_id

        # Load counterpart report
        counterpart = (await db.execute(
            select(Report).where(Report.id == counterpart_id)
        )).scalar_one_or_none()
        if not counterpart:
            continue

        # Check if counterpart has other active matches (excluding the current match)
        other_active_matches_count = (await db.execute(
            select(func.count()).select_from(Match).where(
                or_(
                    Match.lost_report_id == counterpart_id,
                    Match.found_report_id == counterpart_id,
                ),
                Match.status.in_(ACTIVE_STATUSES),
                Match.id != match.id,
            )
        )).scalar() or 0

        if other_active_matches_count == 0:
            # Reset counterpart to 'submitted'
            counterpart.status = ReportStatus.SUBMITTED.value

        # Notify counterpart owner
        await create_notification(
            db,
            user_id=counterpart.user_id,
            type="match_cancelled",
            title_key="notification.match_cancelled",
            payload={
                "match_id": str(match.id),
                "report_id": str(counterpart_id),
                "deleted_report_name": None,  # never leak deleted owner's data
            },
        )


async def purge_report_and_dependencies(
    db: AsyncSession,
    report: Report,
) -> None:
    """Safely delete a report, its matches, conversations, messages, notifications, and Cloudinary image.

    For active/pending/confirmed matches:
    - counterpart reports with no other active match are reset to 'submitted'.
    - counterpart owners receive a 'match_cancelled' notification (created AFTER old notifications cleaned).
    """
    from app.models.conversation import Conversation
    from app.models.match import Match
    from app.models.message import Message
    from app.models.notification import Notification

    # 1. Find all matches referencing this report
    matches_stmt = select(Match).where(
        or_(Match.lost_report_id == report.id, Match.found_report_id == report.id)
    )
    matches = list((await db.execute(matches_stmt)).scalars().all())
    match_ids = [m.id for m in matches]

    # 2. For these matches, find all conversations
    conversation_ids: list[UUID] = []
    if match_ids:
        conv_stmt = select(Conversation).where(Conversation.match_id.in_(match_ids))
        conversations = list((await db.execute(conv_stmt)).scalars().all())
        conversation_ids = [c.id for c in conversations]

        # 3. Delete messages for these conversations
        if conversation_ids:
            await db.execute(
                delete(Message).where(Message.conversation_id.in_(conversation_ids))
            )
            # Delete conversations
            await db.execute(
                delete(Conversation).where(Conversation.id.in_(conversation_ids))
            )

        # 4. Delete matches
        await db.execute(delete(Match).where(Match.id.in_(match_ids)))

    # 5. Clean up old notifications referencing the report, matches, or conversations
    rep_id_str = str(report.id)
    match_id_strs = {str(m_id) for m_id in match_ids}
    conv_id_strs = {str(c_id) for c_id in conversation_ids}

    notifs = list((await db.execute(select(Notification))).scalars().all())
    for notif in notifs:
        if notif.payload and isinstance(notif.payload, dict):
            p = notif.payload
            if (
                p.get("report_id") == rep_id_str
                or p.get("other_report_id") == rep_id_str
                or p.get("match_id") in match_id_strs
                or p.get("conversation_id") in conv_id_strs
            ):
                await db.delete(notif)

    # 5a. Flush deletions so the counterpart notifications are created fresh
    await db.flush()

    # 6. Reset counterpart reports and create match_cancelled notifications
    #    (done AFTER deleting old notifications to avoid them being cleaned up)
    await _reset_counterpart_reports(db, matches, report.id)

    # 7. Delete Cloudinary image by public_id if present
    if report.image_public_id:
        try:
            delete_image(report.image_public_id)
        except Exception:
            pass

    # 8. Delete report row
    await db.delete(report)


async def delete_report(
    db: AsyncSession,
    *,
    report_id: UUID,
    user: User,
    reason: str | None = None,
) -> None:
    """Delete a report, removing any associated Cloudinary photo and writing audit log."""
    report = await get_report_by_id(db, report_id, current_user=user)

    is_owner = report.user_id == user.id
    is_admin = user.role == UserRole.ADMIN.value
    if not (is_owner or is_admin):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="PERMISSION_DENIED",
        )

    before_state = _report_to_dict(report)

    await write_audit_log(
        db,
        actor_id=user.id,
        action="report.deleted",
        entity_type="report",
        entity_id=report.id,
        reason=reason,
        before=before_state,
        after=None,
    )

    await purge_report_and_dependencies(db, report)
    await db.commit()
