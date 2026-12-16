from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..core.security import get_current_user
from ..database import get_db
from ..models import User, Trait
from ..schemas import MemoryOut, MemoryUpdate, TraitOut, MemoryListResponse
from ..services import memory_service

router = APIRouter(prefix="/memory", tags=["memory"])


@router.get("", response_model=MemoryListResponse)
def list_memories(
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    memories = memory_service.get_all_memories(db, user.id)
    traits = db.scalars(select(Trait).where(Trait.user_id == user.id)).all()
    return MemoryListResponse(
        memories=[MemoryOut.model_validate(m) for m in memories],
        traits=[TraitOut.model_validate(t) for t in traits],
    )


@router.put("/{memory_id}", response_model=MemoryOut)
def edit_memory(
    memory_id: int,
    data: MemoryUpdate,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    fields = data.model_dump(exclude_unset=True)
    memory = memory_service.update_memory(db, memory_id, user.id, **fields)
    if not memory:
        raise HTTPException(404, "Memory not found")
    return memory


@router.delete("/{memory_id}", status_code=204)
def delete_memory(
    memory_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    if not memory_service.delete_memory(db, memory_id, user.id):
        raise HTTPException(404, "Memory not found")