"""Match model."""

from __future__ import annotations

import enum
import uuid

from sqlalchemy import Float, ForeignKey, String, UniqueConstraint, Uuid
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, TimestampMixin, UUIDPrimaryKey


class MatchStatus(str, enum.Enum):
    PENDING = "pending"
    CONFIRMED = "confirmed"
    REJECTED = "rejected"


class Match(UUIDPrimaryKey, TimestampMixin, Base):
    __tablename__ = "matches"

    lost_report_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("reports.id"),
        nullable=False,
        index=True,
    )
    found_report_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("reports.id"),
        nullable=False,
        index=True,
    )
    score: Mapped[float] = mapped_column(Float, nullable=False)
    text_score: Mapped[float] = mapped_column(Float, nullable=False)
    status: Mapped[str] = mapped_column(
        String(20),
        nullable=False,
        default=MatchStatus.PENDING.value,
        server_default=MatchStatus.PENDING.value,
    )

    # Relationships
    lost_report = relationship(
        "Report", foreign_keys=[lost_report_id], lazy="selectin"
    )
    found_report = relationship(
        "Report", foreign_keys=[found_report_id], lazy="selectin"
    )
    conversation = relationship(
        "Conversation", back_populates="match", uselist=False, lazy="selectin"
    )

    __table_args__ = (
        UniqueConstraint("lost_report_id", "found_report_id", name="uq_match_reports"),
    )

    def __repr__(self) -> str:
        return f"<Match {self.lost_report_id} ↔ {self.found_report_id} score={self.score:.2f}>"
