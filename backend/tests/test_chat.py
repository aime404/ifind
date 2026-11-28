"""Phase 5 tests — Conversations and real-time WebSocket chat.

Covers:
- REST: list conversations (with last message & unread count), get message history with pagination.
- Phone visibility: shown ONLY if other user has share_phone_with_matches=True.
- Access control: non-participant access rejected.
- Authentication on WebSocket: rejected on invalid or outdated token_version.
- Real-time messages: delivery, persistence, sanitization.
- Message constraints: length <= 1000 characters, per-user rate limit.
- Chat closure: no new messages when match is rejected or both reports resolved; history remains readable.
- Read receipts via read_at.
- In-app notifications: created for new message ONLY if recipient has no active WebSocket connection.
"""

from datetime import date, datetime, timedelta, timezone
from uuid import UUID, uuid4

import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from starlette.testclient import TestClient, WebSocketDenialResponse
from starlette.websockets import WebSocketDisconnect

from app.models.conversation import Conversation
from app.models.match import Match, MatchStatus
from app.models.message import Message
from app.models.notification import Notification
from app.models.report import ModerationState, Report, ReportStatus, ReportType
from app.models.user import User
from app.security import create_access_token, hash_password
from app.services.chat_manager import chat_manager, chat_rate_limiter


async def _create_active_chat_setup(
    db: AsyncSession,
    user1: User,
    user2: User,
    match_status: str = MatchStatus.PENDING.value,
    lost_status: str = ReportStatus.MATCHED.value,
    found_status: str = ReportStatus.MATCHED.value,
) -> tuple[Match, Conversation]:
    """Helper to create a matched report pair and conversation in DB."""
    lost = Report(
        id=uuid4(),
        user_id=user1.id,
        type=ReportType.LOST.value,
        name="Black Samsung Phone",
        description="Galaxy S24 with cracked screen",
        category="phone",
        location="Library",
        event_date=date.today(),
        status=lost_status,
        moderation_state=ModerationState.VISIBLE.value,
    )
    found = Report(
        id=uuid4(),
        user_id=user2.id,
        type=ReportType.FOUND.value,
        name="Black Samsung Phone",
        description="Galaxy S24 found at library",
        category="phone",
        location="Library",
        event_date=date.today(),
        status=found_status,
        moderation_state=ModerationState.VISIBLE.value,
    )
    db.add(lost)
    db.add(found)
    await db.flush()

    match = Match(
        id=uuid4(),
        lost_report_id=lost.id,
        found_report_id=found.id,
        score=0.85,
        text_score=0.80,
        status=match_status,
    )
    db.add(match)
    await db.flush()

    convo = Conversation(id=uuid4(), match_id=match.id)
    db.add(convo)
    await db.commit()
    await db.refresh(convo)
    return match, convo


# ────────────────────────── REST Endpoints Tests ──────────────────────────────


@pytest.mark.asyncio
async def test_list_conversations_empty(client: AsyncClient, user_token: str):
    """User with no matches has an empty conversations list."""
    resp = await client.get("/api/conversations", headers={"Authorization": f"Bearer {user_token}"})
    assert resp.status_code == 200
    assert resp.json()["total"] == 0
    assert resp.json()["items"] == []


@pytest.mark.asyncio
async def test_list_conversations_with_last_message_and_unread_count(
    client: AsyncClient,
    test_user: User,
    user_token: str,
    test_user2: User,
    db_session: AsyncSession,
):
    """Conversations list returns counterpart, unread_count, and last_message summary."""
    _, convo = await _create_active_chat_setup(db_session, test_user, test_user2)

    # Add messages: one from user2 (unread by user1), one earlier from user1
    msg1 = Message(
        conversation_id=convo.id,
        sender_id=test_user.id,
        body="Hello, is this still available?",
        created_at=datetime.now(timezone.utc),
    )
    msg2 = Message(
        conversation_id=convo.id,
        sender_id=test_user2.id,
        body="Yes, I still have it!",
        created_at=datetime.now(timezone.utc),
    )
    db_session.add(msg1)
    db_session.add(msg2)
    await db_session.commit()

    resp = await client.get("/api/conversations", headers={"Authorization": f"Bearer {user_token}"})
    assert resp.status_code == 200
    data = resp.json()
    assert data["total"] == 1
    item = data["items"][0]
    assert item["id"] == str(convo.id)
    assert item["unread_count"] == 1
    assert item["last_message"] is not None
    assert item["last_message"]["body"] == "Yes, I still have it!"
    assert item["other_user"]["full_name"] == test_user2.full_name


@pytest.mark.asyncio
async def test_phone_visibility_respects_setting(
    client: AsyncClient,
    test_user: User,
    user_token: str,
    test_user2: User,
    db_session: AsyncSession,
):
    """Counterpart's phone number is hidden by default and shown ONLY if share_phone_with_matches is true."""
    # Ensure test_user2 has a phone number set
    test_user2.phone = "+250788123456"
    test_user2.share_phone_with_matches = False
    await db_session.commit()

    _, convo = await _create_active_chat_setup(db_session, test_user, test_user2)

    # When share_phone_with_matches is False -> phone is None
    resp = await client.get(f"/api/conversations/{convo.id}", headers={"Authorization": f"Bearer {user_token}"})
    assert resp.status_code == 200
    assert resp.json()["other_user"]["phone"] is None

    # Opt in to sharing phone
    test_user2.share_phone_with_matches = True
    await db_session.commit()

    resp2 = await client.get(f"/api/conversations/{convo.id}", headers={"Authorization": f"Bearer {user_token}"})
    assert resp2.status_code == 200
    assert resp2.json()["other_user"]["phone"] == "+250788123456"


@pytest.mark.asyncio
async def test_non_participant_access_denied(
    client: AsyncClient,
    test_user: User,
    test_user2: User,
    db_session: AsyncSession,
):
    """A user who is not a participant in the match cannot view conversation or messages."""
    _, convo = await _create_active_chat_setup(db_session, test_user, test_user2)

    # Third user
    user3 = User(
        id=uuid4(),
        email="outsider@example.com",
        password_hash=hash_password("Pass123"),
        full_name="Third Party",
        role="user",
        is_active=True,
        token_version=0,
    )
    db_session.add(user3)
    await db_session.commit()
    token3 = create_access_token(user3.id, user3.role, user3.token_version)

    # GET /api/conversations/{id}
    res_convo = await client.get(f"/api/conversations/{convo.id}", headers={"Authorization": f"Bearer {token3}"})
    assert res_convo.status_code == 403

    # GET /api/conversations/{id}/messages
    res_msg = await client.get(f"/api/conversations/{convo.id}/messages", headers={"Authorization": f"Bearer {token3}"})
    assert res_msg.status_code == 403


@pytest.mark.asyncio
async def test_message_history_pagination(
    client: AsyncClient,
    test_user: User,
    user_token: str,
    test_user2: User,
    db_session: AsyncSession,
):
    """GET /api/conversations/{id}/messages returns paginated history in chronological order."""
    _, convo = await _create_active_chat_setup(db_session, test_user, test_user2)

    base_time = datetime.now(timezone.utc)
    for i in range(5):
        m = Message(
            conversation_id=convo.id,
            sender_id=test_user.id if i % 2 == 0 else test_user2.id,
            body=f"Message {i}",
            created_at=base_time + timedelta(seconds=i),
        )
        db_session.add(m)
    await db_session.commit()

    # Limit 2, page 1
    res1 = await client.get(
        f"/api/conversations/{convo.id}/messages?page=1&limit=2",
        headers={"Authorization": f"Bearer {user_token}"},
    )
    assert res1.status_code == 200
    d1 = res1.json()
    assert d1["total"] == 5
    assert len(d1["items"]) == 2
    assert d1["items"][0]["body"] == "Message 0"
    assert d1["items"][1]["body"] == "Message 1"


@pytest.mark.asyncio
async def test_mark_conversation_messages_as_read(
    client: AsyncClient,
    test_user: User,
    user_token: str,
    test_user2: User,
    db_session: AsyncSession,
):
    """POST /api/conversations/{id}/read sets read_at for incoming unread messages."""
    _, convo = await _create_active_chat_setup(db_session, test_user, test_user2)

    msg = Message(
        conversation_id=convo.id,
        sender_id=test_user2.id,
        body="Are you there?",
        read_at=None,
    )
    db_session.add(msg)
    await db_session.commit()

    read_res = await client.post(
        f"/api/conversations/{convo.id}/read",
        headers={"Authorization": f"Bearer {user_token}"},
    )
    assert read_res.status_code == 200
    assert read_res.json()["marked_read"] == 1

    # Verify read_at is now set
    await db_session.refresh(msg)
    assert msg.read_at is not None


# ────────────────────────── WebSocket Chat Tests ──────────────────────────────


def _ws_auth(ws, token: str):
    """Authenticate a newly opened WebSocket by sending JWT as the first message."""
    ws.send_json({"type": "auth", "token": token})
    ack = ws.receive_json()
    assert ack["type"] == "auth_ok"
    return ack


def test_ws_rejects_invalid_token(
    sync_client: TestClient,
    test_user: User,
    test_user2: User,
    db_session: AsyncSession,
):
    """Connecting to WebSocket with an invalid token in first auth message is rejected."""
    import asyncio
    _, convo = asyncio.run(_create_active_chat_setup(db_session, test_user, test_user2))

    with pytest.raises((WebSocketDisconnect, Exception)):
        with sync_client.websocket_connect(f"/api/ws/chat/{convo.id}") as ws:
            ws.send_json({"type": "auth", "token": "invalid-junk-token"})
            ws.receive_json()


def test_ws_rejects_non_auth_first_message(
    sync_client: TestClient,
    test_user: User,
    test_user2: User,
    db_session: AsyncSession,
):
    """Sending a non-auth message first (even with query token) is rejected."""
    import asyncio
    _, convo = asyncio.run(_create_active_chat_setup(db_session, test_user, test_user2))

    with pytest.raises((WebSocketDisconnect, Exception)):
        with sync_client.websocket_connect(f"/api/ws/chat/{convo.id}?token=should-ignore") as ws:
            ws.send_json({"type": "message", "body": "unauthenticated"})
            ws.receive_json()


def test_ws_rejects_outdated_token_version(
    sync_client: TestClient,
    test_user: User,
    test_user2: User,
    db_session: AsyncSession,
):
    """Connecting with a token having an outdated token_version is rejected."""
    import asyncio
    _, convo = asyncio.run(_create_active_chat_setup(db_session, test_user, test_user2))

    # Token with tv=99 while user.token_version=0
    outdated_token = create_access_token(test_user.id, test_user.role, token_version=99)

    with pytest.raises((WebSocketDisconnect, Exception)):
        with sync_client.websocket_connect(f"/api/ws/chat/{convo.id}") as ws:
            ws.send_json({"type": "auth", "token": outdated_token})
            ws.receive_json()


def test_ws_rejects_non_participant(
    sync_client: TestClient,
    test_user: User,
    test_user2: User,
    db_session: AsyncSession,
):
    """A valid user who is not a participant in the match cannot connect."""
    import asyncio
    _, convo = asyncio.run(_create_active_chat_setup(db_session, test_user, test_user2))

    user3 = User(
        id=uuid4(), email="wsoutsider@example.com",
        password_hash=hash_password("Pass123"), full_name="Outsider",
        role="user", is_active=True, token_version=0,
    )
    db_session.add(user3)
    asyncio.run(db_session.commit())
    token3 = create_access_token(user3.id, user3.role, user3.token_version)

    with pytest.raises((WebSocketDisconnect, Exception)):
        with sync_client.websocket_connect(f"/api/ws/chat/{convo.id}") as ws:
            ws.send_json({"type": "auth", "token": token3})
            ws.receive_json()


def test_ws_send_and_receive_message(
    sync_client: TestClient,
    test_user: User,
    user_token: str,
    test_user2: User,
    user2_token: str,
    db_session: AsyncSession,
):
    """Messages sent over WS are persisted in DB, sanitized, and broadcast to counterpart."""
    import asyncio
    _, convo = asyncio.run(_create_active_chat_setup(db_session, test_user, test_user2))

    url = f"/api/ws/chat/{convo.id}"

    with sync_client.websocket_connect(url) as ws1:
        _ws_auth(ws1, user_token)
        with sync_client.websocket_connect(url) as ws2:
            _ws_auth(ws2, user2_token)
            # User 1 sends message with special chars to test HTML escaping
            ws1.send_json({"type": "message", "body": "Hello <script>alert(1)</script> & welcome!"})

            # User 2 receives broadcast
            received = ws2.receive_json()
            assert received["type"] == "new_message"
            msg_data = received["message"]
            assert msg_data["sender_id"] == str(test_user.id)
            assert "&lt;script&gt;alert(1)&lt;/script&gt; &amp; welcome!" in msg_data["body"]

            # User 1 also receives confirmation broadcast
            echo = ws1.receive_json()
            assert echo["type"] == "new_message"
            assert echo["message"]["id"] == msg_data["id"]

    # Verify message is persisted in DB
    msg_id = UUID(msg_data["id"])
    persisted = asyncio.run(db_session.execute(select(Message).where(Message.id == msg_id))).scalar_one()
    assert persisted is not None
    assert "&lt;script&gt;" in persisted.body


def test_ws_message_too_long_rejected(
    sync_client: TestClient,
    test_user: User,
    user_token: str,
    test_user2: User,
    db_session: AsyncSession,
):
    """Messages longer than 1000 characters receive an error and are not broadcast."""
    import asyncio
    _, convo = asyncio.run(_create_active_chat_setup(db_session, test_user, test_user2))

    url = f"/api/ws/chat/{convo.id}"
    with sync_client.websocket_connect(url) as ws:
        _ws_auth(ws, user_token)
        long_body = "x" * 1001
        ws.send_json({"type": "message", "body": long_body})

        err = ws.receive_json()
        assert err["type"] == "error"
        assert err["code"] == "MESSAGE_TOO_LONG"


def test_ws_rate_limiting_enforced(
    sync_client: TestClient,
    test_user: User,
    user_token: str,
    test_user2: User,
    db_session: AsyncSession,
    monkeypatch,
):
    """Rapidly sending messages triggers RATE_LIMITED error."""
    import asyncio
    _, convo = asyncio.run(_create_active_chat_setup(db_session, test_user, test_user2))
    chat_rate_limiter.reset_all()
    monkeypatch.setattr(chat_rate_limiter, "window_seconds", 180.0)

    url = f"/api/ws/chat/{convo.id}"
    with sync_client.websocket_connect(url) as ws:
        _ws_auth(ws, user_token)
        # Max limit is 5 messages per 3s
        for i in range(5):
            ws.send_json({"type": "message", "body": f"Rapid msg {i}"})
            # Drain broadcast echo
            _ = ws.receive_json()

        # 6th message immediately should be rate limited
        ws.send_json({"type": "message", "body": "Trigger rate limit"})
        err = ws.receive_json()
        assert err["type"] == "error"
        assert err["code"] == "RATE_LIMITED"


def test_ws_closed_chat_on_rejected_match(
    sync_client: TestClient,
    test_user: User,
    user_token: str,
    test_user2: User,
    db_session: AsyncSession,
):
    """When match is rejected, chat is closed and new messages are rejected."""
    import asyncio
    _, convo = asyncio.run(
        _create_active_chat_setup(db_session, test_user, test_user2, match_status=MatchStatus.REJECTED.value)
    )

    url = f"/api/ws/chat/{convo.id}"
    with sync_client.websocket_connect(url) as ws:
        _ws_auth(ws, user_token)
        ws.send_json({"type": "message", "body": "Can I still reply?"})
        err = ws.receive_json()
        assert err["type"] == "error"
        assert err["code"] == "CHAT_CLOSED"


def test_ws_closed_chat_when_both_reports_resolved(
    sync_client: TestClient,
    test_user: User,
    user_token: str,
    test_user2: User,
    db_session: AsyncSession,
):
    """When both reports are marked resolved, chat is closed and new messages are rejected."""
    import asyncio
    _, convo = asyncio.run(
        _create_active_chat_setup(
            db_session,
            test_user,
            test_user2,
            match_status=MatchStatus.CONFIRMED.value,
            lost_status=ReportStatus.RESOLVED.value,
            found_status=ReportStatus.RESOLVED.value,
        )
    )

    url = f"/api/ws/chat/{convo.id}"
    with sync_client.websocket_connect(url) as ws:
        _ws_auth(ws, user_token)
        ws.send_json({"type": "message", "body": "Are we done?"})
        err = ws.receive_json()
        assert err["type"] == "error"
        assert err["code"] == "CHAT_CLOSED"


def test_ws_read_receipt_broadcast(
    sync_client: TestClient,
    test_user: User,
    user_token: str,
    test_user2: User,
    user2_token: str,
    db_session: AsyncSession,
):
    """Sending 'read' event over WS marks messages read and broadcasts read_receipt to counterpart."""
    import asyncio
    _, convo = asyncio.run(_create_active_chat_setup(db_session, test_user, test_user2))

    # Add unread message from user 1
    msg = Message(
        conversation_id=convo.id,
        sender_id=test_user.id,
        body="Unread message waiting for ack",
    )
    db_session.add(msg)
    asyncio.run(db_session.commit())

    url = f"/api/ws/chat/{convo.id}"

    with sync_client.websocket_connect(url) as ws1:
        _ws_auth(ws1, user_token)
        with sync_client.websocket_connect(url) as ws2:
            _ws_auth(ws2, user2_token)
            # User 2 sends read ack
            ws2.send_json({"type": "read"})

            # User 1 receives read receipt broadcast
            receipt = ws1.receive_json()
            assert receipt["type"] == "read_receipt"
            assert receipt["reader_id"] == str(test_user2.id)
            assert "read_at" in receipt


def test_notification_created_only_when_recipient_offline(
    sync_client: TestClient,
    test_user: User,
    user_token: str,
    test_user2: User,
    user2_token: str,
    db_session: AsyncSession,
):
    """In-app notification is created for a new message ONLY when recipient is NOT connected to WS."""
    import asyncio
    _, convo = asyncio.run(_create_active_chat_setup(db_session, test_user, test_user2))

    # Case 1: Recipient (User 2) is OFFLINE (not connected to WS)
    url = f"/api/ws/chat/{convo.id}"
    with sync_client.websocket_connect(url) as ws1:
        _ws_auth(ws1, user_token)
        ws1.send_json({"type": "message", "body": "Message while Bob is offline"})
        _ = ws1.receive_json()  # drain echo

    # Check that in-app notification WAS created for User 2
    notifs_offline = asyncio.run(db_session.execute(
        select(Notification).where(
            Notification.user_id == test_user2.id,
            Notification.type == "chat_message",
        )
    )).scalars().all()
    assert len(notifs_offline) == 1

    # Case 2: Recipient (User 2) is ONLINE on WS
    with sync_client.websocket_connect(url) as ws1:
        _ws_auth(ws1, user_token)
        with sync_client.websocket_connect(url) as ws2:
            _ws_auth(ws2, user2_token)
            ws1.send_json({"type": "message", "body": "Message while Bob is online"})
            _ = ws1.receive_json()
            _ = ws2.receive_json()

    # Verify no second notification was created (count remains 1)
    notifs_online = asyncio.run(db_session.execute(
        select(Notification).where(
            Notification.user_id == test_user2.id,
            Notification.type == "chat_message",
        )
    )).scalars().all()
    assert len(notifs_online) == 1
