"""Audit log service — writes audit_logs rows in the current transaction."""

from uuid import UUID

from sqlalchemy.ext.asyncio import AsyncSession

from app.models.audit_log import AuditLog


async def write_audit_log(
    db: AsyncSession,
    *,
    actor_id: UUID | None,
    action: str,
    entity_type: str,
    entity_id: UUID,
    reason: str | None = None,
    before: dict | None = None,
    after: dict | None = None,
) -> AuditLog:
    """Create an audit log entry within the current transaction.

    The caller is responsible for committing the transaction.
    """
    log = AuditLog(
        actor_id=actor_id,
        action=action,
        entity_type=entity_type,
        entity_id=entity_id,
        reason=reason,
        before=before,
        after=after,
    )
    db.add(log)
    return log
