"""Pytest fixtures for iFind backend tests.

Uses an in-memory SQLite database for fast, isolated tests.
Each test gets a fresh database with all tables created.
"""

import os
from collections.abc import AsyncGenerator
from uuid import uuid4

import pytest
import pytest_asyncio
from httpx import ASGITransport, AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.pool import StaticPool

# Override settings BEFORE importing app modules
os.environ["DATABASE_URL"] = "sqlite+aiosqlite:///:memory:"
os.environ["DATABASE_URL_DIRECT"] = "sqlite+aiosqlite:///:memory:"
os.environ["JWT_SECRET"] = "test-secret-key-for-testing-only"
os.environ["JWT_EXPIRE_MINUTES"] = "60"
os.environ["ADMIN_EMAIL"] = ""
os.environ["ADMIN_PASSWORD"] = ""

from app.database import get_db  # noqa: E402
from app.main import app  # noqa: E402
from app.models import Base  # noqa: E402
from app.security import create_access_token, hash_password, pwd_context  # noqa: E402
from app.models.user import User, UserRole  # noqa: E402

# Fast hashing for tests (rounds=4 takes <2ms instead of 250ms)
pwd_context.update(bcrypt__default_rounds=4)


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
    return uploaded_files


@pytest_asyncio.fixture
async def db_session() -> AsyncGenerator[AsyncSession, None]:
    """Create all tables, yield a session, then drop everything.

    Supports SQLite (default) and PostgreSQL via TEST_DATABASE_URL env var.
    """
    test_db_url = os.environ.get("TEST_DATABASE_URL")
    if test_db_url:
        engine = create_async_engine(test_db_url, echo=False, pool_pre_ping=True)
    else:
        engine = create_async_engine(
            "sqlite+aiosqlite://",
            connect_args={"check_same_thread": False},
            poolclass=StaticPool,
            echo=False,
        )

    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

    session_factory = async_sessionmaker(
        engine, class_=AsyncSession, expire_on_commit=False
    )
    async with session_factory() as session:
        yield session

    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.drop_all)
    await engine.dispose()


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
