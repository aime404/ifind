"""Conversation model."""

from __future__ import annotations

import uuid
from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, Index, Uuid, func
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, UUIDPrimaryKey


class Conversation(UUIDPrimaryKey, Base):
    __tablename__ = "conversations"

    match_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("matches.id"),
        nullable=False,
        unique=True,
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False,
    )

    # Relationships
    match = relationship("Match", back_populates="conversation", lazy="selectin")
    messages = relationship("Message", back_populates="conversation", lazy="selectin")

    __table_args__ = (
        Index("ix_conversations_match_id", "match_id"),
    )

    def __repr__(self) -> str:
        return f"<Conversation match={self.match_id}>"

