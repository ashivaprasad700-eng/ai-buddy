"""Database model and table creation helper for superseded messages.

When an existing user message is edited (Option 3), both the original user message
and its assistant reply are marked as superseded so they remain visible in history
with their doubt cards intact, while Nova streams an updated answer for the newly
created message.
"""

from datetime import datetime, timezone
from sqlalchemy import Column, DateTime, ForeignKey, Integer

from app.database import Base, engine


class SupersededMessage(Base):
    """Tracks message IDs that have been superseded by an edit.

    Kept in a lightweight standalone table to avoid modifying existing schema
    or running complex database migrations on nova.db.
    """

    __tablename__ = "superseded_messages"

    id = Column(Integer, primary_key=True, index=True)
    chat_id = Column(Integer, ForeignKey("chats.id", ondelete="CASCADE"), nullable=False, index=True)
    message_id = Column(Integer, unique=True, nullable=False, index=True)
    replaced_by_message_id = Column(Integer, nullable=True, index=True)
    created_at = Column(DateTime, default=lambda: datetime.now(timezone.utc), nullable=False)


def ensure_edit_tables() -> None:
    """Ensure the superseded_messages table exists in SQLite.

    Idempotent: safe to run on app startup without touching existing tables.
    """
    SupersededMessage.__table__.create(bind=engine, checkfirst=True)
