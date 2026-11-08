"""Report model."""

from __future__ import annotations

import enum
import uuid
from datetime import date

from sqlalchemy import Date, ForeignKey, Index, String, Text, Uuid
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, TimestampMixin, UUIDPrimaryKey


class ReportType(str, enum.Enum):
    LOST = "lost"
    FOUND = "found"


class ReportCategory(str, enum.Enum):
    PHONE = "phone"
    ELECTRONICS = "electronics"
    BAG = "bag"
    DOCUMENTS_ID = "documents_id"
    KEYS = "keys"
    CLOTHING = "clothing"
    BOOKS = "books"
    WALLET = "wallet"
    OTHER = "other"


class ReportStatus(str, enum.Enum):
    SUBMITTED = "submitted"
    UNDER_REVIEW = "under_review"
    MATCHED = "matched"
    RESOLVED = "resolved"


class ModerationState(str, enum.Enum):
    VISIBLE = "visible"
    HIDDEN = "hidden"
    FLAGGED = "flagged"
    DUPLICATE = "duplicate"


class Report(UUIDPrimaryKey, TimestampMixin, Base):
    __tablename__ = "reports"

    user_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("users.id"),
        nullable=False,
        index=True,
    )
    type: Mapped[str] = mapped_column(String(10), nullable=False)
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False)
    category: Mapped[str] = mapped_column(String(20), nullable=False)
    location: Mapped[str] = mapped_column(String(300), nullable=False)
    event_date: Mapped["date"] = mapped_column(Date, nullable=False)
    image_url: Mapped[str | None] = mapped_column(Text, nullable=True)
    image_public_id: Mapped[str | None] = mapped_column(String(255), nullable=True)
    status: Mapped[str] = mapped_column(
        String(20),
        nullable=False,
        default=ReportStatus.SUBMITTED.value,
        server_default=ReportStatus.SUBMITTED.value,
    )
    moderation_state: Mapped[str] = mapped_column(
        String(20),
        nullable=False,
        default=ModerationState.VISIBLE.value,
        server_default=ModerationState.VISIBLE.value,
    )

    # Relationships
    user = relationship("User", back_populates="reports", lazy="selectin")

    __table_args__ = (
        Index("ix_reports_type_status_category", "type", "status", "category"),
    )

    def __repr__(self) -> str:
        return f"<Report {self.type}:{self.name}>"

