from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..core.security import get_current_user
from ..database import get_db
from ..models import User
from ..reflection_models import Reflection
from ..services import llm
from ..services import reflection as reflection_service


router = APIRouter(prefix="/reflections", tags=["reflections"])


class GenerateRequest(BaseModel):
    kind: Literal["night", "weekly"]
    timezone_offset: int = Field(default=0, ge=-840, le=840)


def reflection_out(row: Reflection) -> dict:
    return {
        "id": row.id,
        "kind": row.kind,
        "content": row.content,
        "created_at": row.created_at,
    }


@router.get("")
def list_reflections(
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    rows = db.scalars(
        select(Reflection)
        .where(Reflection.user_id == user.id)
        .order_by(Reflection.created_at.desc(), Reflection.id.desc())
        .limit(50)
    ).all()

    return {"reflections": [reflection_out(row) for row in rows]}


@router.post("", status_code=201)
def create_reflection(
    data: GenerateRequest,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    context = reflection_service.collect_context(
        db,
        user.id,
        data.kind,
        data.timezone_offset,
    )

    try:
        content = reflection_service.generate_reflection(
            user,
            data.kind,
            context,
        )
    except ValueError as exc:
        raise HTTPException(502, str(exc)) from exc
    except Exception as exc:
        print(f"[REFLECTION ERROR] {type(exc).__name__}: {exc}")
        raise HTTPException(502, llm.explain_error(exc)) from exc

    row = Reflection(
        user_id=user.id,
        kind=data.kind,
        content=content,
    )

    db.add(row)
    db.commit()
    db.refresh(row)

    return reflection_out(row)


@router.delete("/{reflection_id}", status_code=204)
def delete_reflection(
    reflection_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    row = db.scalar(
        select(Reflection).where(
            Reflection.id == reflection_id,
            Reflection.user_id == user.id,
        )
    )

    if not row:
        raise HTTPException(404, "Reflection not found.")

    db.delete(row)
    db.commit()