import json
from datetime import date, datetime
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import JSON, Date, DateTime
from sqlalchemy.orm import Session

# ↓↓↓ COPY THESE 3 IMPORTS FROM routers/memory.py IF THEY DIFFER ↓↓↓
from app.database import get_db
from app.models import UserProfile
from app.routers.auth import get_current_user
# ↑↑↑

router = APIRouter(prefix="/profile", tags=["profile"])

FIELDS = [
    "level", "grade", "exam_name", "exam_date",
    "subjects", "goals", "learning_style", "hobbies",
]
LIST_FIELDS = {"subjects", "goals", "hobbies"}


class ProfileOut(BaseModel):
    onboarded: bool = False
    level: Optional[str] = None
    grade: Optional[str] = None
    exam_name: Optional[str] = None
    exam_date: Optional[str] = None
    subjects: List[str] = []
    goals: List[str] = []
    learning_style: Optional[str] = None
    hobbies: List[str] = []


class ProfileUpdate(BaseModel):
    onboarded: Optional[bool] = None
    level: Optional[str] = None
    grade: Optional[str] = None
    exam_name: Optional[str] = None
    exam_date: Optional[str] = None  # "YYYY-MM-DD" or null
    subjects: Optional[List[str]] = None
    goals: Optional[List[str]] = None
    learning_style: Optional[str] = None
    hobbies: Optional[List[str]] = None


# ---------- helpers (work whether the column is JSON, Text or Date) ----------

def _col_type(field: str):
    return UserProfile.__table__.c[field].type


def _read(profile, field: str):
    value = getattr(profile, field, None)

    if field in LIST_FIELDS:
        if value is None:
            return []
        if isinstance(value, list):
            return [str(v) for v in value]
        try:
            parsed = json.loads(value)
            if isinstance(parsed, list):
                return [str(v) for v in parsed]
        except (TypeError, ValueError):
            pass
        return [s.strip() for s in str(value).split(",") if s.strip()]

    if isinstance(value, datetime):
        return value.date().isoformat()
    if isinstance(value, date):
        return value.isoformat()
    return value


def _write(profile, field: str, value):
    if field != "onboarded" and not hasattr(UserProfile, field):
        return  # column doesn't exist in your model, skip silently

    if field in LIST_FIELDS:
        cleaned = [str(v).strip() for v in (value or []) if str(v).strip()]
        value = cleaned if isinstance(_col_type(field), JSON) else json.dumps(cleaned)

    elif field == "exam_date":
        if not value:
            value = None
        else:
            parsed = date.fromisoformat(str(value)[:10])  # ValueError if bad
            ctype = _col_type(field)
            if isinstance(ctype, DateTime):
                value = datetime.combine(parsed, datetime.min.time())
            elif isinstance(ctype, Date):
                value = parsed
            else:
                value = parsed.isoformat()

    elif isinstance(value, str):
        value = value.strip() or None

    setattr(profile, field, value)


def _get_profile(db: Session, user) -> UserProfile:
    profile = db.query(UserProfile).filter(UserProfile.user_id == user.id).first()
    if not profile:
        profile = UserProfile(user_id=user.id)
        db.add(profile)
        db.commit()
        db.refresh(profile)
    return profile


def _serialize(profile) -> dict:
    data = {f: _read(profile, f) for f in FIELDS}
    data["onboarded"] = bool(getattr(profile, "onboarded", False))
    return data


# ---------- endpoints ----------

@router.get("", response_model=ProfileOut)
def get_profile(db: Session = Depends(get_db), user=Depends(get_current_user)):
    return _serialize(_get_profile(db, user))


@router.put("", response_model=ProfileOut)
def update_profile(
    body: ProfileUpdate,
    db: Session = Depends(get_db),
    user=Depends(get_current_user),
):
    profile = _get_profile(db, user)
    data = body.model_dump(exclude_unset=True)  # only fields the client sent
    try:
        for field, value in data.items():
            _write(profile, field, value)
    except ValueError:
        raise HTTPException(status_code=400, detail="exam_date must be YYYY-MM-DD")
    db.commit()
    db.refresh(profile)
    return _serialize(profile)