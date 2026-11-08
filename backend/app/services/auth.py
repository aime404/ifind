"""Authentication service — register, login, admin seeding."""

from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.user import User, UserRole
from app.security import create_access_token, hash_password, verify_password
from app.services.audit import write_audit_log


async def get_user_by_email(db: AsyncSession, email: str) -> User | None:
    """Fetch a user by email (case-insensitive)."""
    stmt = select(User).where(func.lower(User.email) == email.lower().strip())
    result = await db.execute(stmt)
    return result.scalar_one_or_none()


async def get_user_by_id(db: AsyncSession, user_id: UUID) -> User | None:
    """Fetch a user by id."""
    stmt = select(User).where(User.id == user_id)
    result = await db.execute(stmt)
    return result.scalar_one_or_none()


async def register_user(
    db: AsyncSession,
    *,
    email: str,
    password: str,
    full_name: str,
) -> tuple[User, str]:
    """Register a new user and return (user, access_token).

    Raises ValueError if email already exists.
    """
    existing = await get_user_by_email(db, email)
    if existing:
        raise ValueError("EMAIL_ALREADY_EXISTS")

    user = User(
        email=email.lower().strip(),
        password_hash=hash_password(password),
        full_name=full_name.strip(),
    )
    db.add(user)
    await db.flush()  # get the user.id

    await write_audit_log(
        db,
        actor_id=user.id,
        action="user.registered",
        entity_type="user",
        entity_id=user.id,
        after={"email": user.email, "full_name": user.full_name},
    )

    await db.commit()
    await db.refresh(user)

    token = create_access_token(user.id, user.role, user.token_version)
    return user, token


async def authenticate_user(
    db: AsyncSession,
    *,
    email: str,
    password: str,
) -> tuple[User, str]:
    """Authenticate a user and return (user, access_token).

    Raises ValueError on invalid credentials or inactive account.
    """
    user = await get_user_by_email(db, email)
    if not user or not verify_password(password, user.password_hash):
        raise ValueError("INVALID_CREDENTIALS")

    if not user.is_active:
        raise ValueError("ACCOUNT_DEACTIVATED")

    if user.deleted_at is not None:
        raise ValueError("ACCOUNT_DELETED")

    token = create_access_token(user.id, user.role, user.token_version)
    return user, token


async def seed_admin(db: AsyncSession, *, email: str, password: str, full_name: str) -> None:
    """Seed the first admin user if no admin exists.

    This runs on startup. If an admin already exists, this is a no-op.
    """
    stmt = select(User).where(User.role == UserRole.ADMIN.value)
    result = await db.execute(stmt)
    existing_admin = result.scalar_one_or_none()

    if existing_admin:
        return

    admin = User(
        email=email.lower().strip(),
        password_hash=hash_password(password),
        full_name=full_name.strip(),
        role=UserRole.ADMIN.value,
        email_verified=True,
        is_active=True,
    )
    db.add(admin)
    await db.flush()

    await write_audit_log(
        db,
        actor_id=None,
        action="user.admin_seeded",
        entity_type="user",
        entity_id=admin.id,
        after={"email": admin.email, "role": admin.role},
    )

    await db.commit()
