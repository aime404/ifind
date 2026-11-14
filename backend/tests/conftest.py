"""Pytest fixtures for iFind backend tests.

Supports in-memory SQLite (default for rapid local testing)
and real Neon PostgreSQL via TEST_DATABASE_URL.
Enforces strict safety checks so tests NEVER run against DATABASE_URL or DATABASE_URL_DIRECT.
"""

import asyncio
import os
import sys
from collections.abc import AsyncGenerator
from pathlib import Path
from urllib.parse import urlparse
from uuid import uuid4

import pytest
import pytest_asyncio
from dotenv import dotenv_values
from httpx import ASGITransport, AsyncClient
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.pool import StaticPool

# Ensure Windows uses SelectorEventLoop for async psycopg compatibility
if sys.platform == "win32":
    asyncio.set_event_loop_policy(asyncio.WindowsSelectorEventLoopPolicy())

# Load real environment variables from .env to perform safety checks
env_path = Path(__file__).resolve().parent.parent / ".env"
real_env = dotenv_values(env_path) if env_path.exists() else {}

PRIMARY_DB_URL = real_env.get("DATABASE_URL")
PRIMARY_DIRECT_URL = real_env.get("DATABASE_URL_DIRECT")
TEST_DB_URL = os.environ.get("TEST_DATABASE_URL") or real_env.get("TEST_DATABASE_URL")


def check_test_db_safety(test_url: str | None, main_url: str | None, direct_url: str | None) -> None:
    """Refuse to run if TEST_DATABASE_URL matches DATABASE_URL or DATABASE_URL_DIRECT."""
    if not test_url:
        return

    # Normalization helper
    def _normalize(url: str) -> str:
        return url.strip().replace("postgresql+psycopg://", "postgresql://")

    norm_test = _normalize(test_url)
    for forbidden, name in ((main_url, "DATABASE_URL"), (direct_url, "DATABASE_URL_DIRECT")):
        if not forbidden:
            continue
        norm_forbidden = _normalize(forbidden)
        if norm_test == norm_forbidden:
            raise pytest.UsageError(
                f"FATAL SAFETY VIOLATION: TEST_DATABASE_URL matches {name}! "
                "Refusing to run tests against primary database."
            )
        try:
            p_test = urlparse(norm_test)
            p_forb = urlparse(norm_forbidden)
            if p_test.hostname and p_test.hostname == p_forb.hostname and p_test.path == p_forb.path:
                raise pytest.UsageError(
                    f"FATAL SAFETY VIOLATION: TEST_DATABASE_URL points to the same host ({p_test.hostname}) "
                    f"and database ({p_test.path}) as {name}! Refusing to run tests."
                )
        except Exception as e:
            if isinstance(e, pytest.UsageError):
                raise


USE_SQLITE = os.environ.get("USE_SQLITE", "").lower() in ("1", "true", "yes")
if USE_SQLITE:
    TEST_DB_URL = None

# Execute safety check immediately upon test session import
check_test_db_safety(TEST_DB_URL, PRIMARY_DB_URL, PRIMARY_DIRECT_URL)

# Configure environment for test runtime
if TEST_DB_URL:
    active_test_url = TEST_DB_URL
    if active_test_url.startswith("postgresql://"):
        active_test_url = active_test_url.replace("postgresql://", "postgresql+psycopg://", 1)
    os.environ["DATABASE_URL"] = active_test_url
    os.environ["DATABASE_URL_DIRECT"] = active_test_url
else:
    active_test_url = "sqlite+aiosqlite:///:memory:"
    os.environ["DATABASE_URL"] = active_test_url
    os.environ["DATABASE_URL_DIRECT"] = active_test_url

os.environ["JWT_SECRET"] = "test-secret-key-for-testing-only"
os.environ["JWT_EXPIRE_MINUTES"] = "60"
os.environ["ADMIN_EMAIL"] = ""
os.environ["ADMIN_PASSWORD"] = ""

from app.database import get_db  # noqa: E402
from app.limiter import limiter  # noqa: E402
from app.main import app  # noqa: E402
from app.models import Base  # noqa: E402
from app.models.user import User, UserRole  # noqa: E402
from app.security import create_access_token, hash_password, pwd_context  # noqa: E402

# Fast hashing for tests (rounds=4 takes <2ms instead of 250ms)
pwd_context.update(bcrypt__default_rounds=4)


@pytest.fixture(autouse=True)
def reset_rate_limiter():
    """Reset rate limiter storage before each test."""
    try:
        limiter.reset()
    except Exception:
        pass
    try:
        from app.services.chat_manager import chat_rate_limiter
        chat_rate_limiter.reset_all()
    except Exception:
        pass


@pytest.fixture(autouse=True)
def override_async_session_factory(monkeypatch):
    """Ensure all components using async_session_factory use the test session factory."""
    monkeypatch.setattr("app.database.async_session_factory", test_session_factory)
    try:
        monkeypatch.setattr("app.routers.chat.async_session_factory", test_session_factory)
    except Exception:
        pass


@pytest.fixture(autouse=True)
def mock_cloudinary(monkeypatch):
    """Mock Cloudinary upload and delete so tests never upload real images."""
    uploaded_files: dict[str, bytes] = {}

    def fake_upload_image(file_bytes: bytes, folder: str = "ifind/reports") -> dict[str, str]:
        import uuid

        fake_id = f"test_{uuid.uuid4().hex[:12]}"
        url = f"https://res.cloudinary.com/demo/image/upload/{fake_id}.jpg"
        uploaded_files[fake_id] = file_bytes
        return {"url": url, "public_id": fake_id}

    def fake_delete_image(public_id: str) -> None:
        uploaded_files.pop(public_id, None)

    monkeypatch.setattr("app.services.cloudinary.upload_image", fake_upload_image)
    monkeypatch.setattr("app.services.cloudinary.delete_image", fake_delete_image)
    monkeypatch.setattr("app.services.report.upload_image", fake_upload_image)
    monkeypatch.setattr("app.services.report.delete_image", fake_delete_image)
    monkeypatch.setattr("app.services.account.upload_image", fake_upload_image)
    monkeypatch.setattr("app.services.account.delete_image", fake_delete_image)
    return uploaded_files


@pytest.fixture(autouse=True)
def mock_email_service(monkeypatch):
    """Mock email service so tests never send real emails."""
    sent_emails: list[dict] = []

    async def fake_send_email(to_email, subject, body_text, body_html=None):
        sent_emails.append({"to": to_email, "subject": subject, "body": body_text})
        return True

    async def fake_send_password_reset(to_email, code, lang="en"):
        sent_emails.append({"to": to_email, "type": "password_reset", "code": code})
        return True

    async def fake_send_email_change_verify(to_email, code, lang="en"):
        sent_emails.append({"to": to_email, "type": "email_change_verify", "code": code})
        return True

    async def fake_send_email_change_notice(to_email, new_email, lang="en"):
        sent_emails.append({"to": to_email, "type": "email_change_notice", "new_email": new_email})
        return True

    monkeypatch.setattr("app.services.email.send_email", fake_send_email)
    monkeypatch.setattr("app.services.email.send_password_reset_email", fake_send_password_reset)
    monkeypatch.setattr("app.services.email.send_email_change_verification", fake_send_email_change_verify)
    monkeypatch.setattr("app.services.email.send_email_change_notice", fake_send_email_change_notice)
    monkeypatch.setattr("app.services.account.send_password_reset_email", fake_send_password_reset)
    monkeypatch.setattr("app.services.account.send_email_change_verification", fake_send_email_change_verify)
    monkeypatch.setattr("app.services.account.send_email_change_notice", fake_send_email_change_notice)

    # Match email mocks
    async def fake_send_match_found(to_email, recipient_name, item_name, match_score, lang="en"):
        sent_emails.append({
            "to": to_email, "type": "match_found", "item": item_name, "score": match_score, "lang": lang,
        })
        return True

    async def fake_send_match_confirmed(to_email, recipient_name, item_name, lang="en"):
        sent_emails.append({
            "to": to_email, "type": "match_confirmed", "item": item_name, "lang": lang,
        })
        return True

    async def fake_send_match_rejected(to_email, recipient_name, item_name, lang="en"):
        sent_emails.append({
            "to": to_email, "type": "match_rejected", "item": item_name, "lang": lang,
        })
        return True

    async def fake_send_match_interest(to_email, recipient_name, item_name, lang="en"):
        sent_emails.append({
            "to": to_email, "type": "match_interest", "item": item_name, "lang": lang,
        })
        return True

    monkeypatch.setattr("app.services.email.send_match_found_email", fake_send_match_found)
    monkeypatch.setattr("app.services.email.send_match_confirmed_email", fake_send_match_confirmed)
    monkeypatch.setattr("app.services.email.send_match_rejected_email", fake_send_match_rejected)
    monkeypatch.setattr("app.services.email.send_match_interest_email", fake_send_match_interest)
    monkeypatch.setattr("app.services.matching.send_match_found_email", fake_send_match_found)
    monkeypatch.setattr("app.services.matching.send_match_confirmed_email", fake_send_match_confirmed)
    monkeypatch.setattr("app.services.matching.send_match_rejected_email", fake_send_match_rejected)
    monkeypatch.setattr("app.services.matching.send_match_interest_email", fake_send_match_interest)
    return sent_emails


# Shared test engine
_is_postgres = active_test_url.startswith("postgresql")

if _is_postgres:
    test_engine = create_async_engine(
        active_test_url,
        echo=False,
        pool_pre_ping=True,
    )
else:
    from sqlalchemy import event

    test_engine = create_async_engine(
        "sqlite+aiosqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
        echo=False,
    )

    @event.listens_for(test_engine.sync_engine, "connect")
    def _set_sqlite_pragma(dbapi_connection, connection_record):
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()

test_session_factory = async_sessionmaker(
    test_engine, class_=AsyncSession, expire_on_commit=False
)


@pytest_asyncio.fixture(scope="session", autouse=True)
async def _init_database():
    """Create all tables at start of test run and drop at end."""
    async with test_engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    yield
    async with test_engine.begin() as conn:
        await conn.run_sync(Base.metadata.drop_all)
    await test_engine.dispose()


CLEANUP_TABLES = [
    "audit_logs",
    "messages",
    "conversations",
    "matches",
    "notifications",
    "email_change_requests",
    "password_reset_tokens",
    "reports",
    "users",
]


@pytest_asyncio.fixture
async def db_session() -> AsyncGenerator[AsyncSession, None]:
    """Yield an active session, cleaning table contents between tests for isolation."""
    async with test_engine.begin() as conn:
        if _is_postgres:
            await conn.execute(text(f"TRUNCATE TABLE {', '.join(CLEANUP_TABLES)} CASCADE"))
        else:
            for tbl in CLEANUP_TABLES:
                await conn.execute(text(f"DELETE FROM {tbl}"))

    async with test_session_factory() as session:
        yield session


@pytest_asyncio.fixture
async def client(db_session: AsyncSession) -> AsyncGenerator[AsyncClient, None]:
    """Async HTTP client with the database dependency overridden."""

    async def override_get_db():
        yield db_session

    app.dependency_overrides[get_db] = override_get_db

    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as ac:
        yield ac

    app.dependency_overrides.clear()


@pytest.fixture
def sync_client(db_session: AsyncSession):
    """Synchronous test client supporting WebSocket connections."""
    from starlette.testclient import TestClient

    async def override_get_db():
        yield db_session

    app.dependency_overrides[get_db] = override_get_db

    with TestClient(app) as tc:
        yield tc

    app.dependency_overrides.clear()


@pytest_asyncio.fixture
async def test_user(db_session: AsyncSession) -> User:
    """Create and return a regular test user."""
    user = User(
        id=uuid4(),
        email="testuser@example.com",
        password_hash=hash_password("TestPass123"),
        full_name="Test User",
        role=UserRole.USER.value,
        is_active=True,
        token_version=0,
    )
    db_session.add(user)
    await db_session.commit()
    await db_session.refresh(user)
    return user


@pytest_asyncio.fixture
async def test_admin(db_session: AsyncSession) -> User:
    """Create and return a test admin user."""
    admin = User(
        id=uuid4(),
        email="admin@example.com",
        password_hash=hash_password("AdminPass123"),
        full_name="Test Admin",
        role=UserRole.ADMIN.value,
        is_active=True,
        email_verified=True,
        token_version=0,
    )
    db_session.add(admin)
    await db_session.commit()
    await db_session.refresh(admin)
    return admin


@pytest_asyncio.fixture
async def user_token(test_user: User) -> str:
    """Return a valid JWT for the test user."""
    return create_access_token(test_user.id, test_user.role, test_user.token_version)


@pytest_asyncio.fixture
async def admin_token(test_admin: User) -> str:
    """Return a valid JWT for the test admin."""
    return create_access_token(test_admin.id, test_admin.role, test_admin.token_version)


@pytest_asyncio.fixture
async def test_user2(db_session: AsyncSession) -> User:
    """Create and return a second regular test user (for matching tests)."""
    user = User(
        id=uuid4(),
        email="testuser2@example.com",
        password_hash=hash_password("TestPass456"),
        full_name="Test User Two",
        role=UserRole.USER.value,
        is_active=True,
        email_notifications_enabled=True,
        preferred_language="fr",
        token_version=0,
    )
    db_session.add(user)
    await db_session.commit()
    await db_session.refresh(user)
    return user


@pytest_asyncio.fixture
async def user2_token(test_user2: User) -> str:
    """Return a valid JWT for the second test user."""
    return create_access_token(test_user2.id, test_user2.role, test_user2.token_version)
