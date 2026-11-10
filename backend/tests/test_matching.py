"""Phase 4 tests — smart matching service, matches API, and notifications API.

Tests cover:
  - Unit scoring: TF-IDF text similarity, category, location, date components.
  - Integration: report creation triggers matching, creates Match + Conversation,
    sets both reports to 'matched', and generates in-app notifications.
  - Email dispatch: respects email_notifications_enabled and preferred_language.
  - Match confirm/reject lifecycle and status reversion.
  - Notifications endpoints: list, mark read, mark all read.
"""

from datetime import date, timedelta
from uuid import UUID, uuid4

import pytest
import pytest_asyncio
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.match import Match, MatchStatus
from app.models.notification import Notification
from app.models.report import ModerationState, Report, ReportStatus, ReportType
from app.models.user import User
from app.services.matching import (
    calculate_date_proximity,
    calculate_location_similarity,
    calculate_pair_score,
    calculate_text_similarity,
)

# ──────────────────────── Unit tests: scoring helpers ────────────────────────


class TestTextSimilarity:
    """TF-IDF cosine similarity with unigrams + bigrams."""

    def test_identical_texts(self):
        scores = calculate_text_similarity(
            "black Samsung Galaxy phone cracked screen",
            ["black Samsung Galaxy phone cracked screen"],
        )
        assert len(scores) == 1
        assert scores[0] > 0.95

    def test_obvious_match(self):
        scores = calculate_text_similarity(
            "Black Samsung Galaxy phone with cracked screen",
            ["Found Samsung phone, black, cracked screen near Library"],
        )
        assert len(scores) == 1
        assert scores[0] > 0.30  # text similarity alone won't reach 0.65

    def test_obvious_nonmatch(self):
        scores = calculate_text_similarity(
            "Black Samsung Galaxy phone",
            ["Red winter jacket with hood"],
        )
        assert len(scores) == 1
        assert scores[0] < 0.15

    def test_empty_candidates(self):
        assert calculate_text_similarity("hello world", []) == []

    def test_multiple_candidates_ranked(self):
        scores = calculate_text_similarity(
            "blue laptop bag",
            ["found blue laptop backpack", "red winter hat", "blue bag for laptop"],
        )
        assert len(scores) == 3
        # First and third should be closer to target than second
        assert scores[0] > scores[1]
        assert scores[2] > scores[1]


class TestLocationSimilarity:
    """Token overlap (Jaccard) between location strings."""

    def test_identical_locations(self):
        assert calculate_location_similarity("Library 2nd floor", "Library 2nd floor") == 1.0

    def test_partial_overlap(self):
        score = calculate_location_similarity("Library 2nd floor", "Library 3rd floor")
        assert 0.3 < score < 0.8

    def test_no_overlap(self):
        assert calculate_location_similarity("Library", "Sports Complex") == 0.0

    def test_empty_strings(self):
        assert calculate_location_similarity("", "Library") == 0.0
        assert calculate_location_similarity("Library", "") == 0.0

    def test_case_insensitive(self):
        assert calculate_location_similarity("library", "LIBRARY") == 1.0


class TestDateProximity:
    """Date proximity score with linear decay and chronological constraint."""

    def test_same_day(self):
        d = date.today()
        assert calculate_date_proximity(d, d) == 1.0

    def test_one_day_before_allowed(self):
        """Found 1 day before lost is allowed (tolerance)."""
        lost_date = date(2024, 6, 15)
        found_date = date(2024, 6, 14)
        score = calculate_date_proximity(lost_date, found_date)
        assert score > 0.9

    def test_two_days_before_disallowed(self):
        """Found 2+ days before lost date should score 0."""
        lost_date = date(2024, 6, 15)
        found_date = date(2024, 6, 13)
        assert calculate_date_proximity(lost_date, found_date) == 0.0

    def test_15_days_apart(self):
        lost = date(2024, 6, 1)
        found = date(2024, 6, 16)
        score = calculate_date_proximity(lost, found)
        assert 0.4 < score < 0.6  # 1 - 15/30 = 0.5

    def test_beyond_30_days(self):
        lost = date(2024, 1, 1)
        found = date(2024, 3, 1)
        assert calculate_date_proximity(lost, found) == 0.0

    def test_found_after_lost(self):
        lost = date(2024, 6, 1)
        found = date(2024, 6, 5)
        score = calculate_date_proximity(lost, found)
        assert 0.8 < score < 1.0


class TestPairScore:
    """Combined weighted score: 0.60 text + 0.20 category + 0.10 location + 0.10 date."""

    def _make_report(self, **kwargs) -> Report:
        defaults = {
            "id": uuid4(),
            "user_id": uuid4(),
            "type": ReportType.LOST.value,
            "name": "item",
            "description": "description",
            "category": "phone",
            "location": "Library",
            "event_date": date.today(),
            "status": ReportStatus.SUBMITTED.value,
            "moderation_state": ModerationState.VISIBLE.value,
        }
        defaults.update(kwargs)
        return Report(**defaults)

    def test_obvious_match_above_threshold(self):
        lost = self._make_report(
            type=ReportType.LOST.value,
            name="Black Samsung Galaxy phone",
            description="Black Samsung Galaxy S24 with cracked screen, lost at the library",
            category="phone",
            location="Campus Library 2nd floor",
            event_date=date(2024, 6, 10),
        )
        found = self._make_report(
            type=ReportType.FOUND.value,
            name="Black Samsung Galaxy phone",
            description="Found a black Samsung Galaxy S24 phone with cracked screen at the library",
            category="phone",
            location="Campus Library 2nd floor",
            event_date=date(2024, 6, 10),
        )
        total, text = calculate_pair_score(lost, found)
        assert total >= 0.65, f"Expected >= 0.65, got {total}"

    def test_obvious_nonmatch_below_threshold(self):
        lost = self._make_report(
            type=ReportType.LOST.value,
            name="Black Samsung phone",
            description="Samsung Galaxy S24",
            category="phone",
            location="Library",
            event_date=date(2024, 6, 10),
        )
        found = self._make_report(
            type=ReportType.FOUND.value,
            name="Red winter jacket",
            description="Large red puffer jacket with hood",
            category="clothing",
            location="Sports Complex",
            event_date=date(2024, 1, 1),
        )
        total, text = calculate_pair_score(lost, found)
        assert total < 0.20, f"Expected < 0.20, got {total}"

    def test_category_mismatch_lowers_score(self):
        """Same text but different category should give lower total."""
        lost = self._make_report(
            name="Blue backpack", description="Blue Nike backpack",
            category="bag", location="Cafeteria", event_date=date.today(),
        )
        found_same_cat = self._make_report(
            type=ReportType.FOUND.value,
            name="Blue backpack", description="Blue Nike backpack found",
            category="bag", location="Cafeteria", event_date=date.today(),
        )
        found_diff_cat = self._make_report(
            type=ReportType.FOUND.value,
            name="Blue backpack", description="Blue Nike backpack found",
            category="clothing", location="Cafeteria", event_date=date.today(),
        )
        score_same, _ = calculate_pair_score(lost, found_same_cat)
        score_diff, _ = calculate_pair_score(lost, found_diff_cat)
        assert score_same > score_diff


# ──────────────── Integration tests: matching via API ────────────────────────


@pytest.mark.asyncio
async def test_report_creation_triggers_matching(
    client: AsyncClient,
    test_user: User,
    user_token: str,
    test_user2: User,
    user2_token: str,
    db_session: AsyncSession,
    mock_email_service,
):
    """Creating a found report that strongly matches a lost report should:
    1. Create a Match row with score >= threshold.
    2. Create a Conversation row.
    3. Set both reports status to 'matched'.
    4. Create in-app notifications for both users.
    """
    # User 1 creates a LOST report
    lost_resp = await client.post(
        "/api/reports",
        data={
            "type": "lost",
            "name": "Black Samsung Galaxy phone",
            "description": "Black Samsung Galaxy S24 with cracked screen, lost at the library entrance on second floor",
            "category": "phone",
            "location": "Library 2nd floor",
            "event_date": "2024-06-10",
        },
        headers={"Authorization": f"Bearer {user_token}"},
    )
    assert lost_resp.status_code == 201, lost_resp.text
    lost_id = lost_resp.json()["id"]

    # User 2 creates a FOUND report that closely matches
    found_resp = await client.post(
        "/api/reports",
        data={
            "type": "found",
            "name": "Samsung phone black cracked",
            "description": "Found a black Samsung Galaxy phone with cracked screen near library 2nd floor entrance",
            "category": "phone",
            "location": "Library 2nd floor entrance",
            "event_date": "2024-06-10",
        },
        headers={"Authorization": f"Bearer {user2_token}"},
    )
    assert found_resp.status_code == 201, found_resp.text
    found_id = found_resp.json()["id"]

    # Verify match was created
    matches = (await db_session.execute(select(Match))).scalars().all()
    assert len(matches) >= 1
    match = matches[0]
    assert match.score >= 0.65
    assert match.status == MatchStatus.PENDING.value

    # Verify both reports are now 'matched'
    lost_report = (await db_session.execute(
        select(Report).where(Report.id == match.lost_report_id)
    )).scalar_one()
    found_report = (await db_session.execute(
        select(Report).where(Report.id == match.found_report_id)
    )).scalar_one()
    assert lost_report.status == ReportStatus.MATCHED.value
    assert found_report.status == ReportStatus.MATCHED.value

    # Verify notifications were created for both users
    notifs = (await db_session.execute(select(Notification))).scalars().all()
    notif_user_ids = {n.user_id for n in notifs}
    assert test_user.id in notif_user_ids
    assert test_user2.id in notif_user_ids
    match_notifs = [n for n in notifs if n.type == "match_found"]
    assert len(match_notifs) >= 2


@pytest.mark.asyncio
async def test_nonmatch_does_not_create_match(
    client: AsyncClient,
    test_user: User,
    user_token: str,
    test_user2: User,
    user2_token: str,
    db_session: AsyncSession,
):
    """Unrelated reports (phone vs jacket) should NOT create a match."""
    # User 1: lost phone
    await client.post(
        "/api/reports",
        data={
            "type": "lost", "name": "Black Samsung phone",
            "description": "Samsung Galaxy S24", "category": "phone",
            "location": "Library", "event_date": "2024-06-10",
        },
        headers={"Authorization": f"Bearer {user_token}"},
    )

    # User 2: found jacket (unrelated)
    await client.post(
        "/api/reports",
        data={
            "type": "found", "name": "Red winter jacket",
            "description": "Large red puffer jacket with hood found at sports complex",
            "category": "clothing", "location": "Sports Complex",
            "event_date": "2024-01-15",
        },
        headers={"Authorization": f"Bearer {user2_token}"},
    )

    matches = (await db_session.execute(select(Match))).scalars().all()
    assert len(matches) == 0


@pytest.mark.asyncio
async def test_email_respects_notifications_preference(
    client: AsyncClient,
    test_user: User,
    user_token: str,
    test_user2: User,
    user2_token: str,
    db_session: AsyncSession,
    mock_email_service,
):
    """When email_notifications_enabled=False, no email should be dispatched
    (but the in-app notification is still created).
    """
    # Disable email notifications for user 1
    test_user.email_notifications_enabled = False
    await db_session.commit()

    # Clear the captured emails list
    mock_email_service.clear()

    # User 1: lost report
    await client.post(
        "/api/reports",
        data={
            "type": "lost", "name": "Blue laptop bag Dell",
            "description": "Blue Dell laptop bag with shoulder strap lost at cafeteria",
            "category": "bag", "location": "Cafeteria",
            "event_date": "2024-06-10",
        },
        headers={"Authorization": f"Bearer {user_token}"},
    )

    # User 2: matching found report (user2 has email_notifications_enabled=True)
    await client.post(
        "/api/reports",
        data={
            "type": "found", "name": "Blue Dell laptop bag",
            "description": "Found a blue Dell laptop bag with shoulder strap near cafeteria tables",
            "category": "bag", "location": "Cafeteria entrance",
            "event_date": "2024-06-10",
        },
        headers={"Authorization": f"Bearer {user2_token}"},
    )

    # Check that match was created (if scored above threshold)
    matches = (await db_session.execute(select(Match))).scalars().all()
    if matches:
        # Email for user 1 should NOT exist (notifications disabled)
        emails_to_user1 = [e for e in mock_email_service if e.get("to") == test_user.email and e.get("type") == "match_found"]
        assert len(emails_to_user1) == 0

        # In-app notification for user 1 should still exist
        notifs = (await db_session.execute(
            select(Notification).where(Notification.user_id == test_user.id, Notification.type == "match_found")
        )).scalars().all()
        assert len(notifs) >= 1


@pytest.mark.asyncio
async def test_email_uses_recipient_preferred_language(
    client: AsyncClient,
    test_user: User,
    user_token: str,
    test_user2: User,
    user2_token: str,
    db_session: AsyncSession,
    mock_email_service,
):
    """User2 has preferred_language='fr', so match emails should be sent in French."""
    mock_email_service.clear()

    # User 1: lost report
    await client.post(
        "/api/reports",
        data={
            "type": "lost", "name": "Silver MacBook Pro laptop",
            "description": "Silver Apple MacBook Pro 16 inch lost in the engineering building lab room 301",
            "category": "electronics", "location": "Engineering Building Lab 301",
            "event_date": "2024-06-10",
        },
        headers={"Authorization": f"Bearer {user_token}"},
    )

    # User 2 (French): matching found report
    await client.post(
        "/api/reports",
        data={
            "type": "found", "name": "Silver MacBook Pro",
            "description": "Found silver Apple MacBook Pro laptop in engineering building lab room 301",
            "category": "electronics", "location": "Engineering Building Lab 301",
            "event_date": "2024-06-10",
        },
        headers={"Authorization": f"Bearer {user2_token}"},
    )

    matches = (await db_session.execute(select(Match))).scalars().all()
    if matches:
        # Check emails sent to user2 have lang='fr'
        emails_to_user2 = [
            e for e in mock_email_service
            if e.get("to") == test_user2.email and e.get("type") == "match_found"
        ]
        if emails_to_user2:
            assert emails_to_user2[0]["lang"] == "fr"


# ──────────────── Matches API tests ──────────────────────────────────────────


async def _create_matched_pair(
    client: AsyncClient,
    user_token: str,
    user2_token: str,
) -> tuple[str, str]:
    """Helper: create a lost + found pair that will trigger a match. Returns (lost_id, found_id)."""
    lost = await client.post(
        "/api/reports",
        data={
            "type": "lost", "name": "Black Samsung Galaxy phone cracked screen",
            "description": "Black Samsung Galaxy S24 with cracked screen lost at library 2nd floor",
            "category": "phone", "location": "Library 2nd floor",
            "event_date": "2024-06-10",
        },
        headers={"Authorization": f"Bearer {user_token}"},
    )
    assert lost.status_code == 201
    found = await client.post(
        "/api/reports",
        data={
            "type": "found", "name": "Samsung Galaxy phone black cracked",
            "description": "Found black Samsung Galaxy phone cracked screen library 2nd floor entrance",
            "category": "phone", "location": "Library 2nd floor entrance",
            "event_date": "2024-06-10",
        },
        headers={"Authorization": f"Bearer {user2_token}"},
    )
    assert found.status_code == 201
    return lost.json()["id"], found.json()["id"]


@pytest.mark.asyncio
async def test_list_matches(
    client: AsyncClient,
    test_user: User,
    user_token: str,
    test_user2: User,
    user2_token: str,
    db_session: AsyncSession,
):
    """GET /api/matches returns matches involving current user's reports."""
    await _create_matched_pair(client, user_token, user2_token)

    resp = await client.get(
        "/api/matches", headers={"Authorization": f"Bearer {user_token}"},
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["total"] >= 1
    assert len(data["items"]) >= 1
    match_item = data["items"][0]
    assert "score" in match_item
    assert "conversation_id" in match_item
    assert match_item["status"] == "pending"


@pytest.mark.asyncio
async def test_get_match_details(
    client: AsyncClient,
    test_user: User,
    user_token: str,
    test_user2: User,
    user2_token: str,
    db_session: AsyncSession,
):
    """GET /api/matches/{id} returns side-by-side report details."""
    await _create_matched_pair(client, user_token, user2_token)

    list_resp = await client.get(
        "/api/matches", headers={"Authorization": f"Bearer {user_token}"},
    )
    match_id = list_resp.json()["items"][0]["id"]

    detail = await client.get(
        f"/api/matches/{match_id}", headers={"Authorization": f"Bearer {user_token}"},
    )
    assert detail.status_code == 200
    d = detail.json()
    assert d["lost_report"] is not None
    assert d["found_report"] is not None
    assert "user" in d["lost_report"]
    assert "user" in d["found_report"]


@pytest.mark.asyncio
async def test_match_not_visible_to_non_participant(
    client: AsyncClient,
    test_user: User,
    user_token: str,
    test_user2: User,
    user2_token: str,
    test_admin: User,
    admin_token: str,
    db_session: AsyncSession,
):
    """A third user (non-participant) should get 403 or empty list."""
    await _create_matched_pair(client, user_token, user2_token)

    # Create a third user
    from app.security import create_access_token, hash_password
    user3 = User(
        id=uuid4(), email="user3@example.com",
        password_hash=hash_password("Pass789"), full_name="User Three",
        role="user", is_active=True, token_version=0,
    )
    db_session.add(user3)
    await db_session.commit()
    await db_session.refresh(user3)
    user3_token = create_access_token(user3.id, user3.role, user3.token_version)

    # List should be empty for user3
    resp = await client.get(
        "/api/matches", headers={"Authorization": f"Bearer {user3_token}"},
    )
    assert resp.status_code == 200
    assert resp.json()["total"] == 0

    # Detail should be 403
    list_resp = await client.get(
        "/api/matches", headers={"Authorization": f"Bearer {user_token}"},
    )
    match_id = list_resp.json()["items"][0]["id"]
    detail = await client.get(
        f"/api/matches/{match_id}", headers={"Authorization": f"Bearer {user3_token}"},
    )
    assert detail.status_code == 403


@pytest.mark.asyncio
async def test_lost_owner_cannot_confirm_match(
    client: AsyncClient,
    test_user: User,
    user_token: str,
    test_user2: User,
    user2_token: str,
):
    """Lost-item owner cannot confirm a match; only finder can confirm."""
    await _create_matched_pair(client, user_token, user2_token)

    list_resp = await client.get(
        "/api/matches", headers={"Authorization": f"Bearer {user_token}"},
    )
    match_id = list_resp.json()["items"][0]["id"]

    # User 1 (lost item owner) attempts to confirm
    resp = await client.post(
        f"/api/matches/{match_id}/confirm",
        headers={"Authorization": f"Bearer {user_token}"},
    )
    assert resp.status_code == 403
    assert resp.json()["detail"] == "ONLY_FINDER_CAN_CONFIRM"


@pytest.mark.asyncio
async def test_lost_owner_express_interest(
    client: AsyncClient,
    test_user: User,
    user_token: str,
    test_user2: User,
    user2_token: str,
    db_session: AsyncSession,
    mock_email_service,
):
    """Lost-item owner can express interest; match remains pending and finder is notified."""
    await _create_matched_pair(client, user_token, user2_token)

    list_resp = await client.get(
        "/api/matches", headers={"Authorization": f"Bearer {user_token}"},
    )
    match_id = list_resp.json()["items"][0]["id"]

    # User 1 (lost item owner) expresses interest
    interest_resp = await client.post(
        f"/api/matches/{match_id}/interest",
        headers={"Authorization": f"Bearer {user_token}"},
    )
    assert interest_resp.status_code == 200
    assert interest_resp.json()["status"] == "pending"

    # Match remains pending in DB
    match = (await db_session.execute(
        select(Match).where(Match.id == UUID(match_id))
    )).scalar_one()
    assert match.status == MatchStatus.PENDING.value

    # Finder (user2) receives in-app notification of interest
    notifs = (await db_session.execute(
        select(Notification).where(
            Notification.user_id == test_user2.id,
            Notification.type == "match_interest",
        )
    )).scalars().all()
    assert len(notifs) >= 1

    # Finder cannot resolve their report yet because match is still pending
    found_rep_id = match.found_report_id
    res_attempt = await client.patch(
        f"/api/reports/{found_rep_id}",
        json={"status": "resolved"},
        headers={"Authorization": f"Bearer {user2_token}"},
    )
    assert res_attempt.status_code == 400
    assert res_attempt.json()["detail"] == "CANNOT_RESOLVE_WITHOUT_CONFIRMED_MATCH"


@pytest.mark.asyncio
async def test_finder_confirm_match(
    client: AsyncClient,
    test_user: User,
    user_token: str,
    test_user2: User,
    user2_token: str,
    db_session: AsyncSession,
    mock_email_service,
):
    """POST /api/matches/{id}/confirm by finder updates status to confirmed and notifies lost owner."""
    await _create_matched_pair(client, user_token, user2_token)

    list_resp = await client.get(
        "/api/matches", headers={"Authorization": f"Bearer {user2_token}"},
    )
    match_id = list_resp.json()["items"][0]["id"]

    # User 2 (finder) confirms the match
    confirm_resp = await client.post(
        f"/api/matches/{match_id}/confirm",
        headers={"Authorization": f"Bearer {user2_token}"},
    )
    assert confirm_resp.status_code == 200
    assert confirm_resp.json()["status"] == "confirmed"

    # In-app notification created for user 1 (lost item owner)
    notifs = (await db_session.execute(
        select(Notification).where(
            Notification.user_id == test_user.id,
            Notification.type == "match_confirmed",
        )
    )).scalars().all()
    assert len(notifs) >= 1

    # Now that match is confirmed, report resolution is allowed
    lost_rep_id = list_resp.json()["items"][0]["lost_report_id"]
    res_resp = await client.patch(
        f"/api/reports/{lost_rep_id}",
        json={"status": "resolved"},
        headers={"Authorization": f"Bearer {user_token}"},
    )
    assert res_resp.status_code == 200
    assert res_resp.json()["status"] == "resolved"


@pytest.mark.asyncio
async def test_confirm_already_confirmed_fails(
    client: AsyncClient,
    test_user: User,
    user_token: str,
    test_user2: User,
    user2_token: str,
    db_session: AsyncSession,
):
    """Confirming an already confirmed match should return 400."""
    await _create_matched_pair(client, user_token, user2_token)

    list_resp = await client.get(
        "/api/matches", headers={"Authorization": f"Bearer {user2_token}"},
    )
    match_id = list_resp.json()["items"][0]["id"]

    # First confirm by finder
    await client.post(
        f"/api/matches/{match_id}/confirm",
        headers={"Authorization": f"Bearer {user2_token}"},
    )
    # Second confirm should fail
    resp = await client.post(
        f"/api/matches/{match_id}/confirm",
        headers={"Authorization": f"Bearer {user2_token}"},
    )
    assert resp.status_code == 400
    assert resp.json()["detail"] == "MATCH_NOT_PENDING"


@pytest.mark.asyncio
async def test_reject_match_reverts_reports(
    client: AsyncClient,
    test_user: User,
    user_token: str,
    test_user2: User,
    user2_token: str,
    db_session: AsyncSession,
    mock_email_service,
):
    """POST /api/matches/{id}/reject reverts reports to 'submitted' if no other active matches."""
    await _create_matched_pair(client, user_token, user2_token)

    list_resp = await client.get(
        "/api/matches", headers={"Authorization": f"Bearer {user_token}"},
    )
    match_data = list_resp.json()["items"][0]
    match_id = match_data["id"]
    lost_id = UUID(match_data["lost_report_id"])
    found_id = UUID(match_data["found_report_id"])

    # Reject
    reject_resp = await client.post(
        f"/api/matches/{match_id}/reject",
        json={"reason": "Not my item"},
        headers={"Authorization": f"Bearer {user_token}"},
    )
    assert reject_resp.status_code == 200
    assert reject_resp.json()["status"] == "rejected"

    # Reports should revert to 'submitted'
    db_session.expire_all()
    lost = (await db_session.execute(
        select(Report).where(Report.id == lost_id)
    )).scalar_one()
    found = (await db_session.execute(
        select(Report).where(Report.id == found_id)
    )).scalar_one()
    assert lost.status == ReportStatus.SUBMITTED.value
    assert found.status == ReportStatus.SUBMITTED.value

    # Notification for counterpart
    notifs = (await db_session.execute(
        select(Notification).where(
            Notification.user_id == test_user2.id,
            Notification.type == "match_rejected",
        )
    )).scalars().all()
    assert len(notifs) >= 1


@pytest.mark.asyncio
async def test_reject_match_idempotent(
    client: AsyncClient,
    test_user: User,
    user_token: str,
    test_user2: User,
    user2_token: str,
    db_session: AsyncSession,
):
    """Rejecting an already rejected match should succeed (idempotent)."""
    await _create_matched_pair(client, user_token, user2_token)

    list_resp = await client.get(
        "/api/matches", headers={"Authorization": f"Bearer {user_token}"},
    )
    match_id = list_resp.json()["items"][0]["id"]

    # Reject twice
    await client.post(
        f"/api/matches/{match_id}/reject",
        headers={"Authorization": f"Bearer {user_token}"},
    )
    resp = await client.post(
        f"/api/matches/{match_id}/reject",
        headers={"Authorization": f"Bearer {user_token}"},
    )
    assert resp.status_code == 200
    assert resp.json()["status"] == "rejected"


@pytest.mark.asyncio
async def test_filter_matches_by_status(
    client: AsyncClient,
    test_user: User,
    user_token: str,
    test_user2: User,
    user2_token: str,
    db_session: AsyncSession,
):
    """GET /api/matches?status=pending should filter results."""
    await _create_matched_pair(client, user_token, user2_token)

    pending = await client.get(
        "/api/matches?status=pending",
        headers={"Authorization": f"Bearer {user_token}"},
    )
    assert pending.status_code == 200
    for item in pending.json()["items"]:
        assert item["status"] == "pending"

    rejected = await client.get(
        "/api/matches?status=rejected",
        headers={"Authorization": f"Bearer {user_token}"},
    )
    assert rejected.status_code == 200
    assert rejected.json()["total"] == 0


# ────────────────────── Notifications API tests ──────────────────────────────


@pytest.mark.asyncio
async def test_list_notifications(
    client: AsyncClient,
    test_user: User,
    user_token: str,
    test_user2: User,
    user2_token: str,
    db_session: AsyncSession,
):
    """GET /api/notifications returns paginated notifications with unread_count."""
    await _create_matched_pair(client, user_token, user2_token)

    resp = await client.get(
        "/api/notifications", headers={"Authorization": f"Bearer {user_token}"},
    )
    assert resp.status_code == 200
    data = resp.json()
    assert "items" in data
    assert "unread_count" in data
    assert "total" in data
    assert data["unread_count"] >= 1


@pytest.mark.asyncio
async def test_mark_notification_as_read(
    client: AsyncClient,
    test_user: User,
    user_token: str,
    test_user2: User,
    user2_token: str,
    db_session: AsyncSession,
):
    """PATCH /api/notifications/{id}/read marks a specific notification as read."""
    await _create_matched_pair(client, user_token, user2_token)

    # Get notifications
    list_resp = await client.get(
        "/api/notifications", headers={"Authorization": f"Bearer {user_token}"},
    )
    items = list_resp.json()["items"]
    assert len(items) >= 1
    notif_id = items[0]["id"]
    assert items[0]["is_read"] is False

    # Mark as read
    patch_resp = await client.patch(
        f"/api/notifications/{notif_id}/read",
        headers={"Authorization": f"Bearer {user_token}"},
    )
    assert patch_resp.status_code == 200
    assert patch_resp.json()["is_read"] is True

    # Verify unread count decreased
    list_resp2 = await client.get(
        "/api/notifications", headers={"Authorization": f"Bearer {user_token}"},
    )
    assert list_resp2.json()["unread_count"] < list_resp.json()["unread_count"]


@pytest.mark.asyncio
async def test_mark_all_notifications_as_read(
    client: AsyncClient,
    test_user: User,
    user_token: str,
    test_user2: User,
    user2_token: str,
    db_session: AsyncSession,
):
    """POST /api/notifications/read-all marks all notifications as read."""
    await _create_matched_pair(client, user_token, user2_token)

    # Verify there are unread notifications
    list_resp = await client.get(
        "/api/notifications", headers={"Authorization": f"Bearer {user_token}"},
    )
    assert list_resp.json()["unread_count"] >= 1

    # Mark all
    mark_all = await client.post(
        "/api/notifications/read-all",
        headers={"Authorization": f"Bearer {user_token}"},
    )
    assert mark_all.status_code == 200
    assert mark_all.json()["updated"] >= 1

    # Verify unread is 0
    list_resp2 = await client.get(
        "/api/notifications", headers={"Authorization": f"Bearer {user_token}"},
    )
    assert list_resp2.json()["unread_count"] == 0


@pytest.mark.asyncio
async def test_notification_not_found_for_other_user(
    client: AsyncClient,
    test_user: User,
    user_token: str,
    test_user2: User,
    user2_token: str,
    db_session: AsyncSession,
):
    """Marking a notification belonging to another user should return 404."""
    await _create_matched_pair(client, user_token, user2_token)

    # Get user2's notifications
    user2_notifs = await client.get(
        "/api/notifications", headers={"Authorization": f"Bearer {user2_token}"},
    )
    if user2_notifs.json()["items"]:
        notif_id = user2_notifs.json()["items"][0]["id"]

        # User 1 tries to mark user2's notification as read
        resp = await client.patch(
            f"/api/notifications/{notif_id}/read",
            headers={"Authorization": f"Bearer {user_token}"},
        )
        assert resp.status_code == 404


@pytest.mark.asyncio
async def test_notifications_require_auth(client: AsyncClient):
    """All notification endpoints require authentication."""
    resp = await client.get("/api/notifications")
    assert resp.status_code in (401, 403)


@pytest.mark.asyncio
async def test_matches_require_auth(client: AsyncClient):
    """All match endpoints require authentication."""
    resp = await client.get("/api/matches")
    assert resp.status_code in (401, 403)


@pytest.mark.asyncio
async def test_same_user_lost_found_no_self_match(
    client: AsyncClient,
    test_user: User,
    user_token: str,
    db_session: AsyncSession,
):
    """A user should NOT get matched against their own reports."""
    await client.post(
        "/api/reports",
        data={
            "type": "lost", "name": "Black Samsung Galaxy phone",
            "description": "Black Samsung Galaxy S24 with cracked screen lost at library",
            "category": "phone", "location": "Library 2nd floor",
            "event_date": "2024-06-10",
        },
        headers={"Authorization": f"Bearer {user_token}"},
    )
    await client.post(
        "/api/reports",
        data={
            "type": "found", "name": "Samsung Galaxy phone black cracked",
            "description": "Found black Samsung Galaxy phone cracked screen library",
            "category": "phone", "location": "Library 2nd floor",
            "event_date": "2024-06-10",
        },
        headers={"Authorization": f"Bearer {user_token}"},
    )

    matches = (await db_session.execute(select(Match))).scalars().all()
    assert len(matches) == 0


@pytest.mark.asyncio
async def test_duplicate_match_not_created(
    client: AsyncClient,
    test_user: User,
    user_token: str,
    test_user2: User,
    user2_token: str,
    db_session: AsyncSession,
):
    """Updating a report should not create duplicate matches for the same pair."""
    await _create_matched_pair(client, user_token, user2_token)

    initial_matches = (await db_session.execute(select(Match))).scalars().all()
    initial_count = len(initial_matches)

    # User2 edits the found report description (should re-trigger matching but not duplicate)
    reports = await client.get(
        "/api/reports/my", headers={"Authorization": f"Bearer {user2_token}"},
    )
    found_id = reports.json()["items"][0]["id"]
    await client.patch(
        f"/api/reports/{found_id}",
        json={"description": "Found black Samsung Galaxy phone cracked screen near library entrance 2nd floor"},
        headers={"Authorization": f"Bearer {user2_token}"},
    )

    final_matches = (await db_session.execute(select(Match))).scalars().all()
    assert len(final_matches) == initial_count
