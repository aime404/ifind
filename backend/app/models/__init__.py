"""SQLAlchemy model package — import all models so Alembic can see them."""

from app.models.base import Base  # noqa: F401
from app.models.user import User  # noqa: F401
from app.models.report import Report  # noqa: F401
from app.models.match import Match  # noqa: F401
from app.models.notification import Notification  # noqa: F401
from app.models.conversation import Conversation  # noqa: F401
from app.models.message import Message  # noqa: F401
from app.models.email_change_request import EmailChangeRequest  # noqa: F401
from app.models.password_reset_token import PasswordResetToken  # noqa: F401
from app.models.audit_log import AuditLog  # noqa: F401

__all__ = [
    "Base",
    "User",
    "Report",
    "Match",
    "Notification",
    "Conversation",
    "Message",
    "EmailChangeRequest",
    "PasswordResetToken",
    "AuditLog",
]
