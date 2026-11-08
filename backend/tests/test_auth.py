"""Tests for auth endpoints — register, login, JWT, token_version."""

import pytest
from httpx import AsyncClient

from app.models.user import User
from app.security import create_access_token


# ─── Registration ───────────────────────────────────────────────────────────

@pytest.mark.asyncio
async def test_register_success(client: AsyncClient):
    """Registering with valid data returns 201 and a token."""
    resp = await client.post("/api/auth/register", json={
        "email": "new@example.com",
        "password": "StrongPass1",
        "full_name": "New User",
    })
    assert resp.status_code == 201
    data = resp.json()
    assert "access_token" in data
    assert data["token_type"] == "bearer"


@pytest.mark.asyncio
async def test_register_duplicate_email(client: AsyncClient):
    """Registering with an existing email returns 409."""
    payload = {
        "email": "dup@example.com",
        "password": "StrongPass1",
        "full_name": "User One",
    }
    resp1 = await client.post("/api/auth/register", json=payload)
    assert resp1.status_code == 201

    resp2 = await client.post("/api/auth/register", json=payload)
    assert resp2.status_code == 409
    assert resp2.json()["detail"] == "EMAIL_ALREADY_EXISTS"


@pytest.mark.asyncio
async def test_register_case_insensitive_email(client: AsyncClient):
    """Email uniqueness is case-insensitive."""
    await client.post("/api/auth/register", json={
        "email": "Case@Example.COM",
        "password": "StrongPass1",
        "full_name": "User A",
    })
    resp = await client.post("/api/auth/register", json={
        "email": "case@example.com",
        "password": "StrongPass1",
        "full_name": "User B",
    })
    assert resp.status_code == 409


@pytest.mark.asyncio
async def test_register_short_password(client: AsyncClient):
    """Password shorter than 8 chars is rejected."""
    resp = await client.post("/api/auth/register", json={
        "email": "short@example.com",
        "password": "short",
        "full_name": "Short Pass",
    })
    assert resp.status_code == 422


@pytest.mark.asyncio
async def test_register_invalid_email(client: AsyncClient):
    """Invalid email format is rejected."""
    resp = await client.post("/api/auth/register", json={
        "email": "not-an-email",
        "password": "StrongPass1",
        "full_name": "Bad Email",
    })
    assert resp.status_code == 422


@pytest.mark.asyncio
async def test_register_missing_name(client: AsyncClient):
    """Missing full_name is rejected."""
    resp = await client.post("/api/auth/register", json={
        "email": "noname@example.com",
        "password": "StrongPass1",
    })
    assert resp.status_code == 422


# ─── Login ──────────────────────────────────────────────────────────────────

@pytest.mark.asyncio
async def test_login_success(client: AsyncClient, test_user: User):
    """Logging in with correct credentials returns a token."""
    resp = await client.post("/api/auth/login", json={
        "email": "testuser@example.com",
        "password": "TestPass123",
    })
    assert resp.status_code == 200
    data = resp.json()
    assert "access_token" in data
    assert data["token_type"] == "bearer"


@pytest.mark.asyncio
async def test_login_wrong_password(client: AsyncClient, test_user: User):
    """Wrong password returns 401."""
    resp = await client.post("/api/auth/login", json={
        "email": "testuser@example.com",
        "password": "WrongPassword",
    })
    assert resp.status_code == 401
    assert resp.json()["detail"] == "INVALID_CREDENTIALS"


@pytest.mark.asyncio
async def test_login_nonexistent_email(client: AsyncClient):
    """Non-existent email returns 401."""
    resp = await client.post("/api/auth/login", json={
        "email": "nobody@example.com",
        "password": "SomePass123",
    })
    assert resp.status_code == 401
    assert resp.json()["detail"] == "INVALID_CREDENTIALS"


@pytest.mark.asyncio
async def test_login_case_insensitive(client: AsyncClient, test_user: User):
    """Login email is case-insensitive."""
    resp = await client.post("/api/auth/login", json={
        "email": "TestUser@Example.COM",
        "password": "TestPass123",
    })
    assert resp.status_code == 200
    assert "access_token" in resp.json()


@pytest.mark.asyncio
async def test_login_deactivated_user(client: AsyncClient, db_session, test_user: User):
    """Deactivated users cannot log in."""
    test_user.is_active = False
    db_session.add(test_user)
    await db_session.commit()

    resp = await client.post("/api/auth/login", json={
        "email": "testuser@example.com",
        "password": "TestPass123",
    })
    assert resp.status_code == 403
    assert resp.json()["detail"] == "ACCOUNT_DEACTIVATED"


# ─── Get Me (JWT validation) ───────────────────────────────────────────────

@pytest.mark.asyncio
async def test_get_me_success(client: AsyncClient, test_user: User, user_token: str):
    """Valid JWT returns the current user profile."""
    resp = await client.get(
        "/api/auth/me",
        headers={"Authorization": f"Bearer {user_token}"},
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["email"] == "testuser@example.com"
    assert data["full_name"] == "Test User"
    assert data["role"] == "user"


@pytest.mark.asyncio
async def test_get_me_no_token(client: AsyncClient):
    """Request without a token returns 401."""
    resp = await client.get("/api/auth/me")
    assert resp.status_code == 401


@pytest.mark.asyncio
async def test_get_me_invalid_token(client: AsyncClient):
    """Invalid JWT returns 401."""
    resp = await client.get(
        "/api/auth/me",
        headers={"Authorization": "Bearer invalid.token.here"},
    )
    assert resp.status_code == 401


# ─── Token Version (JWT invalidation) ──────────────────────────────────────

@pytest.mark.asyncio
async def test_token_rejected_after_version_increment(
    client: AsyncClient, db_session, test_user: User
):
    """A JWT issued with an old token_version is rejected."""
    # Create a token with current version (0)
    old_token = create_access_token(
        test_user.id, test_user.role, test_user.token_version
    )

    # Increment token_version (simulates password change)
    test_user.token_version += 1
    db_session.add(test_user)
    await db_session.commit()

    # Old token should be rejected
    resp = await client.get(
        "/api/auth/me",
        headers={"Authorization": f"Bearer {old_token}"},
    )
    assert resp.status_code == 401
    assert resp.json()["detail"] == "TOKEN_REVOKED"


@pytest.mark.asyncio
async def test_new_token_works_after_version_increment(
    client: AsyncClient, db_session, test_user: User
):
    """A JWT with the new token_version is accepted."""
    # Increment version
    test_user.token_version += 1
    db_session.add(test_user)
    await db_session.commit()

    # New token with updated version
    new_token = create_access_token(
        test_user.id, test_user.role, test_user.token_version
    )
    resp = await client.get(
        "/api/auth/me",
        headers={"Authorization": f"Bearer {new_token}"},
    )
    assert resp.status_code == 200


# ─── Admin Seeding ──────────────────────────────────────────────────────────

@pytest.mark.asyncio
async def test_admin_seed(db_session):
    """seed_admin creates an admin when none exists."""
    from app.services.auth import seed_admin, get_user_by_email

    await seed_admin(
        db_session,
        email="seeded@admin.com",
        password="AdminPass1",
        full_name="Seeded Admin",
    )

    admin = await get_user_by_email(db_session, "seeded@admin.com")
    assert admin is not None
    assert admin.role == "admin"
    assert admin.email_verified is True


@pytest.mark.asyncio
async def test_admin_seed_noop_when_exists(db_session, test_admin: User):
    """seed_admin is a no-op when an admin already exists."""
    from app.services.auth import seed_admin, get_user_by_email

    await seed_admin(
        db_session,
        email="another@admin.com",
        password="AdminPass2",
        full_name="Another Admin",
    )

    another = await get_user_by_email(db_session, "another@admin.com")
    assert another is None  # should not have been created


# ─── Health Check ───────────────────────────────────────────────────────────

@pytest.mark.asyncio
async def test_health_check(client: AsyncClient):
    """Health endpoint returns ok."""
    resp = await client.get("/api/health")
    assert resp.status_code == 200
    assert resp.json()["status"] == "ok"


# ─── Admin role check ──────────────────────────────────────────────────────

@pytest.mark.asyncio
async def test_admin_user_role(client: AsyncClient, test_admin: User, admin_token: str):
    """Admin user has admin role in token response."""
    resp = await client.get(
        "/api/auth/me",
        headers={"Authorization": f"Bearer {admin_token}"},
    )
    assert resp.status_code == 200
    assert resp.json()["role"] == "admin"
