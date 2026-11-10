"""Smart matching service for iFind reports using TF-IDF, category, location, and date."""

import logging
import math
import re
from datetime import date, timedelta
from typing import Any
from uuid import UUID

from fastapi import BackgroundTasks, HTTPException, status
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity
from sqlalchemy import func, or_, select, update
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.config import settings
from app.models.conversation import Conversation
from app.models.match import Match, MatchStatus
from app.models.report import ModerationState, Report, ReportStatus, ReportType
from app.models.user import User, UserRole
from app.services.audit import write_audit_log
from app.services.email import (
    send_match_confirmed_email,
    send_match_found_email,
    send_match_interest_email,
    send_match_rejected_email,
)
from app.services.notification import create_notification

logger = logging.getLogger("ifind.matching")

# Weights defined in the specification
WEIGHT_TEXT = 0.60
WEIGHT_CATEGORY = 0.20
WEIGHT_LOCATION = 0.10
WEIGHT_DATE = 0.10


def calculate_location_similarity(loc1: str, loc2: str) -> float:
    """Calculate token overlap (Jaccard similarity) between two location strings."""
    tokens1 = set(re.findall(r"\w+", (loc1 or "").lower()))
    tokens2 = set(re.findall(r"\w+", (loc2 or "").lower()))
    if not tokens1 or not tokens2:
        return 0.0
    intersection = tokens1 & tokens2
    union = tokens1 | tokens2
    return len(intersection) / len(union) if union else 0.0


def calculate_date_proximity(lost_date: date, found_date: date) -> float:
    """Calculate date proximity score (1.0 same day, decaying linearly to 0 at 30 days).

    Found date must not be earlier than lost date minus 1 day.
    """
    if found_date < (lost_date - timedelta(days=1)):
        return 0.0

    diff_days = abs((lost_date - found_date).days)
    if diff_days > 30:
        return 0.0
    return max(0.0, 1.0 - (diff_days / 30.0))


def calculate_text_similarity(target_text: str, candidate_texts: list[str]) -> list[float]:
    """Compute TF-IDF cosine similarities with unigrams + bigrams and English stopwords."""
    if not candidate_texts:
        return []

    corpus = [target_text] + candidate_texts
    try:
        tfidf = TfidfVectorizer(stop_words="english", lowercase=True, ngram_range=(1, 2))
        matrix = tfidf.fit_transform(corpus)
        if matrix.shape[1] == 0:
            return [0.0] * len(candidate_texts)
        similarities = cosine_similarity(matrix[0:1], matrix[1:]).flatten()
        return [float(score) for score in similarities]
    except ValueError:
        # Happens if corpus only contains stopwords
        return [0.0] * len(candidate_texts)


def calculate_pair_score(lost_report: Report, found_report: Report) -> tuple[float, float]:
    """Calculate overall combined match score and text score for a lost-found pair."""
    # 1. Text
    lost_text = f"{lost_report.name} {lost_report.description}"
    found_text = f"{found_report.name} {found_report.description}"
    text_scores = calculate_text_similarity(lost_text, [found_text])
    text_score = text_scores[0] if text_scores else 0.0

    # 2. Category
    cat_score = 1.0 if lost_report.category == found_report.category else 0.0

    # 3. Location
    loc_score = calculate_location_similarity(lost_report.location, found_report.location)

    # 4. Date
    date_score = calculate_date_proximity(lost_report.event_date, found_report.event_date)

    total_score = (
        WEIGHT_TEXT * text_score
        + WEIGHT_CATEGORY * cat_score
        + WEIGHT_LOCATION * loc_score
        + WEIGHT_DATE * date_score
    )
    return round(total_score, 4), round(text_score, 4)


async def find_and_create_matches(
    db: AsyncSession,
    *,
    report: Report,
    background_tasks: BackgroundTasks | None = None,
) -> list[Match]:
    """Search for strong matches for a report, create Match and Conversation rows, and notify both users."""
    # Opposite type
    target_type = (
        ReportType.FOUND.value
        if report.type == ReportType.LOST.value
        else ReportType.LOST.value
    )

    # Fetch candidate reports of opposite type that are active, visible, and belong to different users
    stmt = (
        select(Report)
        .options(selectinload(Report.user))
        .where(
            Report.type == target_type,
            Report.user_id != report.user_id,
            Report.moderation_state == ModerationState.VISIBLE.value,
            Report.status.in_([ReportStatus.SUBMITTED.value, ReportStatus.UNDER_REVIEW.value]),
        )
    )
    candidates = list((await db.execute(stmt)).scalars().all())
    if not candidates:
        return []

    # Score all candidates
    target_text = f"{report.name} {report.description}"
    candidate_texts = [f"{c.name} {c.description}" for c in candidates]
    text_scores = calculate_text_similarity(target_text, candidate_texts)

    scored_candidates: list[tuple[Report, float, float]] = []
    for candidate, txt_score in zip(candidates, text_scores, strict=True):
        cat_score = 1.0 if report.category == candidate.category else 0.0
        loc_score = calculate_location_similarity(report.location, candidate.location)

        if report.type == ReportType.LOST.value:
            dt_score = calculate_date_proximity(report.event_date, candidate.event_date)
        else:
            dt_score = calculate_date_proximity(candidate.event_date, report.event_date)

        total_score = (
            WEIGHT_TEXT * txt_score
            + WEIGHT_CATEGORY * cat_score
            + WEIGHT_LOCATION * loc_score
            + WEIGHT_DATE * dt_score
        )

        if total_score >= settings.MATCH_STRONG_THRESHOLD:
            scored_candidates.append((candidate, round(total_score, 4), round(txt_score, 4)))

    if not scored_candidates:
        return []

    # Sort descending by score and keep at most top 3
    scored_candidates.sort(key=lambda x: x[1], reverse=True)
    top_matches = scored_candidates[:3]

    created_matches: list[Match] = []

    # Ensure report owner is loaded
    if not report.user:
        user_stmt = select(User).where(User.id == report.user_id)
        report_user = (await db.execute(user_stmt)).scalar_one()
    else:
        report_user = report.user

    for candidate, final_score, txt_score in top_matches:
        if report.type == ReportType.LOST.value:
            lost_rep, found_rep = report, candidate
            lost_user, found_user = report_user, candidate.user
        else:
            lost_rep, found_rep = candidate, report
            lost_user, found_user = candidate.user, report_user

        # Avoid duplicate match creation
        check_stmt = select(Match).where(
            Match.lost_report_id == lost_rep.id,
            Match.found_report_id == found_rep.id,
        )
        existing = (await db.execute(check_stmt)).scalar_one_or_none()
        if existing:
            continue

        # 1. Create Match
        match = Match(
            lost_report_id=lost_rep.id,
            found_report_id=found_rep.id,
            score=final_score,
            text_score=txt_score,
            status=MatchStatus.PENDING.value,
        )
        db.add(match)
        await db.flush()

        # 2. Create Conversation
        convo = Conversation(match_id=match.id)
        db.add(convo)

        # 3. Update both reports status to 'matched'
        before_lost_status = lost_rep.status
        before_found_status = found_rep.status
        lost_rep.status = ReportStatus.MATCHED.value
        found_rep.status = ReportStatus.MATCHED.value

        # 4. In-app notifications for both users
        await create_notification(
            db,
            user_id=lost_user.id,
            type="match_found",
            title_key="notification.match_found",
            payload={
                "match_id": str(match.id),
                "report_id": str(lost_rep.id),
                "other_report_id": str(found_rep.id),
                "score": final_score,
            },
        )
        await create_notification(
            db,
            user_id=found_user.id,
            type="match_found",
            title_key="notification.match_found",
            payload={
                "match_id": str(match.id),
                "report_id": str(found_rep.id),
                "other_report_id": str(lost_rep.id),
                "score": final_score,
            },
        )

        # 5. Send emails in user preferred language if notifications enabled
        if background_tasks:
            if lost_user.email_notifications_enabled:
                background_tasks.add_task(
                    send_match_found_email,
                    lost_user.email,
                    lost_user.full_name,
                    lost_rep.name,
                    final_score,
                    lost_user.preferred_language,
                )
            if found_user.email_notifications_enabled:
                background_tasks.add_task(
                    send_match_found_email,
                    found_user.email,
                    found_user.full_name,
                    found_rep.name,
                    final_score,
                    found_user.preferred_language,
                )

        # 6. Audit logs
        await write_audit_log(
            db,
            actor_id=None,
            action="match.created",
            entity_type="match",
            entity_id=match.id,
            after={
                "score": final_score,
                "text_score": txt_score,
                "lost_report_id": str(lost_rep.id),
                "found_report_id": str(found_rep.id),
            },
        )
        if before_lost_status != lost_rep.status:
            await write_audit_log(
                db,
                actor_id=None,
                action="report.status_changed",
                entity_type="report",
                entity_id=lost_rep.id,
                before={"status": before_lost_status},
                after={"status": lost_rep.status},
            )
        if before_found_status != found_rep.status:
            await write_audit_log(
                db,
                actor_id=None,
                action="report.status_changed",
                entity_type="report",
                entity_id=found_rep.id,
                before={"status": before_found_status},
                after={"status": found_rep.status},
            )

        created_matches.append(match)

    if created_matches:
        await db.commit()
        for m in created_matches:
            await db.refresh(m)

    return created_matches


async def get_match_by_id(
    db: AsyncSession,
    match_id: UUID,
    *,
    user: User,
) -> Match:
    """Fetch a single match by ID, ensuring user is a participant or admin."""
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
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="MATCH_NOT_FOUND",
        )

    is_owner = user.id in (match.lost_report.user_id, match.found_report.user_id)
    is_admin = user.role == UserRole.ADMIN.value
    if not (is_owner or is_admin):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="PERMISSION_DENIED",
        )

    return match


async def list_user_matches(
    db: AsyncSession,
    *,
    user: User,
    match_status: MatchStatus | None = None,
    page: int = 1,
    limit: int = 20,
) -> tuple[list[Match], int, int]:
    """List matches involving reports created by the current user."""
    page = max(1, page)
    limit = max(1, min(100, limit))
    offset = (page - 1) * limit

    # Get IDs of all reports owned by user
    user_report_ids_stmt = select(Report.id).where(Report.user_id == user.id)
    user_report_ids = (await db.execute(user_report_ids_stmt)).scalars().all()

    if not user_report_ids:
        return [], 0, 0

    base_query = select(Match).where(
        or_(
            Match.lost_report_id.in_(user_report_ids),
            Match.found_report_id.in_(user_report_ids),
        )
    )

    if match_status:
        val = match_status.value if hasattr(match_status, "value") else str(match_status)
        base_query = base_query.where(Match.status == val)

    # Count total
    count_stmt = select(func.count()).select_from(base_query.subquery())
    total_count = (await db.execute(count_stmt)).scalar() or 0
    total_pages = math.ceil(total_count / limit) if total_count > 0 else 0

    # Fetch items
    items_stmt = (
        base_query.options(
            selectinload(Match.lost_report).selectinload(Report.user),
            selectinload(Match.found_report).selectinload(Report.user),
            selectinload(Match.conversation),
        )
        .order_by(Match.created_at.desc())
        .offset(offset)
        .limit(limit)
    )
    items = list((await db.execute(items_stmt)).scalars().all())

    return items, total_count, total_pages


async def confirm_match(
    db: AsyncSession,
    *,
    match_id: UUID,
    user: User,
    background_tasks: BackgroundTasks | None = None,
) -> Match:
    """Confirm a pending match, notifying the counterpart user.

    A match becomes 'confirmed' ONLY when the FOUND report's owner (or admin) confirms it.
    The lost-item owner cannot confirm the match directly.
    """
    match = await get_match_by_id(db, match_id, user=user)

    if match.status != MatchStatus.PENDING.value:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="MATCH_NOT_PENDING",
        )

    # Restriction: only the FOUND report's owner or an admin can confirm
    is_finder = user.id == match.found_report.user_id
    is_admin = user.role == UserRole.ADMIN.value
    if not (is_finder or is_admin):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="ONLY_FINDER_CAN_CONFIRM",
        )

    before_state = {"status": match.status}
    match.status = MatchStatus.CONFIRMED.value
    after_state = {"status": match.status}

    # Identify counterpart user (the lost report owner)
    other_user = match.lost_report.user
    item_name = match.found_report.name

    # Create notification for lost report owner
    await create_notification(
        db,
        user_id=other_user.id,
        type="match_confirmed",
        title_key="notification.match_confirmed",
        payload={"match_id": str(match.id), "report_id": str(match.lost_report_id)},
    )

    # Send email notification
    if background_tasks and other_user.email_notifications_enabled:
        background_tasks.add_task(
            send_match_confirmed_email,
            other_user.email,
            other_user.full_name,
            item_name,
            other_user.preferred_language,
        )

    await write_audit_log(
        db,
        actor_id=user.id,
        action="match.confirmed",
        entity_type="match",
        entity_id=match.id,
        before=before_state,
        after=after_state,
    )

    await db.commit()
    await db.refresh(match)
    return match


async def express_match_interest(
    db: AsyncSession,
    *,
    match_id: UUID,
    user: User,
    background_tasks: BackgroundTasks | None = None,
) -> Match:
    """Lost-item owner expresses interest in a match.

    Does NOT confirm the match (match stays PENDING).
    Notifies the finder that the lost-item owner believes this may be their item.
    """
    match = await get_match_by_id(db, match_id, user=user)

    if match.status != MatchStatus.PENDING.value:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="MATCH_NOT_PENDING",
        )

    # Only lost report owner (or admin) can express interest
    is_lost_owner = user.id == match.lost_report.user_id
    is_admin = user.role == UserRole.ADMIN.value
    if not (is_lost_owner or is_admin):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="FINDER_SHOULD_CONFIRM_MATCH",
        )

    # Notify finder
    finder = match.found_report.user
    item_name = match.found_report.name

    await create_notification(
        db,
        user_id=finder.id,
        type="match_interest",
        title_key="notification.match_interest",
        payload={
            "match_id": str(match.id),
            "report_id": str(match.found_report_id),
            "lost_report_id": str(match.lost_report_id),
        },
    )

    if background_tasks and finder.email_notifications_enabled:
        background_tasks.add_task(
            send_match_interest_email,
            finder.email,
            finder.full_name,
            item_name,
            finder.preferred_language,
        )

    await write_audit_log(
        db,
        actor_id=user.id,
        action="match.interest_expressed",
        entity_type="match",
        entity_id=match.id,
        after={"match_id": str(match.id), "status": match.status},
    )

    await db.commit()
    await db.refresh(match)
    return match


async def reject_match(
    db: AsyncSession,
    *,
    match_id: UUID,
    user: User,
    reason: str | None = None,
    background_tasks: BackgroundTasks | None = None,
) -> Match:
    """Reject a match. If reports have no other active matches, revert status to submitted."""
    match = await get_match_by_id(db, match_id, user=user)

    if match.status == MatchStatus.REJECTED.value:
        return match

    before_state = {"status": match.status}
    match.status = MatchStatus.REJECTED.value
    after_state = {"status": match.status}

    # Check lost report: if no other active match, revert status to submitted
    for rep in (match.lost_report, match.found_report):
        active_stmt = select(func.count()).where(
            or_(
                Match.lost_report_id == rep.id,
                Match.found_report_id == rep.id,
            ),
            Match.id != match.id,
            Match.status.in_([MatchStatus.PENDING.value, MatchStatus.CONFIRMED.value]),
        )
        active_count = (await db.execute(active_stmt)).scalar() or 0
        if active_count == 0 and rep.status == ReportStatus.MATCHED.value:
            old_s = rep.status
            rep.status = ReportStatus.SUBMITTED.value
            await write_audit_log(
                db,
                actor_id=user.id,
                action="report.status_changed",
                entity_type="report",
                entity_id=rep.id,
                before={"status": old_s},
                after={"status": rep.status},
            )

    # Identify counterpart user
    if user.id == match.lost_report.user_id:
        other_user = match.found_report.user
        item_name = match.lost_report.name
    else:
        other_user = match.lost_report.user
        item_name = match.found_report.name

    # In-app notification for counterpart
    await create_notification(
        db,
        user_id=other_user.id,
        type="match_rejected",
        title_key="notification.match_rejected",
        payload={"match_id": str(match.id)},
    )

    # Send email notification
    if background_tasks and other_user.email_notifications_enabled:
        background_tasks.add_task(
            send_match_rejected_email,
            other_user.email,
            other_user.full_name,
            item_name,
            other_user.preferred_language,
        )

    await write_audit_log(
        db,
        actor_id=user.id,
        action="match.rejected",
        entity_type="match",
        entity_id=match.id,
        reason=reason,
        before=before_state,
        after=after_state,
    )

    await db.commit()
    await db.refresh(match)
    return match
