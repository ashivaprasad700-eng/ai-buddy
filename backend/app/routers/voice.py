from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session

# COPY THESE IMPORTS FROM routers/memory.py IF THEY DIFFER
from app.database import get_db
from app.models import Chat, Message
from app.routers.auth import get_current_user

router = APIRouter(prefix="/voice", tags=["voice"])


class MarkItem(BaseModel):
    id: int
    duration: Optional[float] = None


class MarkBody(BaseModel):
    chat_id: int
    kind: str = "voice"  # "voice" or "call"
    messages: List[MarkItem]


@router.post("/mark")
def mark_voice(
    body: MarkBody,
    db: Session = Depends(get_db),
    user=Depends(get_current_user),
):
    if body.kind not in ("voice", "call"):
        raise HTTPException(status_code=400, detail="kind must be 'voice' or 'call'")

    chat = (
        db.query(Chat)
        .filter(Chat.id == body.chat_id, Chat.user_id == user.id)
        .first()
    )
    if not chat:
        raise HTTPException(status_code=404, detail="Chat not found")

    for item in body.messages:
        msg = (
            db.query(Message)
            .filter(Message.id == item.id, Message.chat_id == chat.id)
            .first()
        )
        if not msg:
            continue
        msg.type = body.kind
        msg.transcript = msg.content
        if item.duration is not None:
            msg.duration = round(item.duration, 1)

    db.commit()
    return {"ok": True}