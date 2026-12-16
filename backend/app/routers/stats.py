from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..core.security import get_current_user
from ..database import get_db
from ..models import BuddyProfile, Chat, Memory, Message, Trait, User

router = APIRouter(prefix="/stats", tags=["stats"])

# Bond curve: level 1 needs 100 XP, then each level needs 50 more than the last.
XP_BASE = 100
XP_STEP = 50


def _xp_needed(level: int) -> int:
    return XP_BASE + (level - 1) * XP_STEP


def _level_progress(xp: int) -> tuple[int, int, int]:
    """Total XP -> (level, xp inside this level, xp needed for the next)."""
    level = 1
    left = max(0, int(xp or 0))
    need = _xp_needed(level)
    while left >= need and level < 99:
        left -= need
        level += 1
        need = _xp_needed(level)
    return level, left, need


@router.get("")
def get_stats(
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    buddy = db.scalar(select(BuddyProfile).where(BuddyProfile.user_id == user.id))
    xp = buddy.bond_xp if buddy else 0
    level, into, need = _level_progress(xp)

    memories = db.scalar(
        select(func.count(Memory.id)).where(Memory.user_id == user.id)
    ) or 0
    traits = db.scalar(
        select(func.count(Trait.id)).where(Trait.user_id == user.id)
    ) or 0
    chats = db.scalar(
        select(func.count(Chat.id)).where(Chat.user_id == user.id)
    ) or 0
    messages = db.scalar(
        select(func.count(Message.id))
        .join(Chat, Chat.id == Message.chat_id)
        .where(Chat.user_id == user.id)
    ) or 0
    voice = db.scalar(
        select(func.count(Message.id))
        .join(Chat, Chat.id == Message.chat_id)
        .where(Chat.user_id == user.id, Message.type != "text")
    ) or 0

    rows = db.execute(
        select(Memory.category, func.count(Memory.id))
        .where(Memory.user_id == user.id)
        .group_by(Memory.category)
        .order_by(func.count(Memory.id).desc())
    ).all()
    categories = [{"category": c or "event", "count": n} for c, n in rows]

    cutoff = datetime.now(timezone.utc).replace(tzinfo=None) - timedelta(hours=24)
    fresh = db.scalar(
        select(func.count(Memory.id)).where(
            Memory.user_id == user.id,
            Memory.created_at >= cutoff,
        )
    ) or 0

    return {
        "bond": {
            "name": buddy.name if buddy else "Nova",
            "tone": buddy.tone if buddy else "chill",
            "level": level,
            "xp": xp,
            "xp_into_level": into,
            "xp_for_next": need,
            "progress": round(into / need, 3) if need else 0.0,
        },
        "counts": {
            "memories": memories,
            "traits": traits,
            "chats": chats,
            "messages": messages,
            "voice": voice,
        },
        "categories": categories,
        "fresh_memories": fresh,
    }