from datetime import datetime
from typing import Literal
from pydantic import BaseModel, EmailStr, Field, ConfigDict

Mode = Literal["friend", "study", "focus", "teachback"]
Depth = Literal["simple", "standard", "exam"]

# ───────── Auth ─────────
class RegisterRequest(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    email: EmailStr
    password: str = Field(min_length=8, max_length=72)


class LoginRequest(BaseModel):
    email: EmailStr
    password: str


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    name: str
    email: EmailStr
    created_at: datetime


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserOut


# ───────── Chat ─────────
class ChatCreate(BaseModel):
    mode: Mode = "friend"
    title: str = Field(default="New chat", max_length=200)


class ChatUpdate(BaseModel):
    mode: Mode | None = None
    title: str | None = Field(default=None, max_length=200)


class ChatOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    title: str
    mode: str
    created_at: datetime
    updated_at: datetime


class MessageIn(BaseModel):
    content: str = Field(default="", max_length=30000)
    mode: Mode | None = None
    voice: str | None = None
    depth: Depth | None = None
    attachment_ids: list[int] = Field(default_factory=list, max_length=4)


class EditIn(BaseModel):
    content: str = ""
    depth: Depth | None = None


class RetryIn(BaseModel):
    depth: Depth | None = None


class AttachmentOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    original_name: str
    mime_type: str
    kind: str
    size: int
    extracted_text: str | None = None
    retrieval_url: str | None = None


class MessageOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    role: str
    content: str
    type: str
    transcript: str | None = None
    duration: float | None = None
    memories_used: list = []
    created_at: datetime
    attachments: list[AttachmentOut] = Field(default_factory=list)


# ───────── Doubt threads ─────────
class DoubtIn(BaseModel):
    content: str = Field(min_length=1, max_length=4000)


class DoubtMessageOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    role: str
    content: str
    created_at: datetime


class DoubtThreadOut(BaseModel):
    message_id: int
    thread_id: int | None = None
    messages: list[DoubtMessageOut] = Field(default_factory=list)


class DoubtExchangeOut(BaseModel):
    thread_id: int
    doubt_count: int
    messages: list[DoubtMessageOut]


class DoubtSummaryOut(BaseModel):
    message_id: int
    count: int


# ───────── Memory ─────────
class MemoryUpdate(BaseModel):
    text: str | None = None
    category: str | None = None
    importance: int | None = Field(default=None, ge=1, le=10)


class MemoryOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    text: str
    category: str
    importance: int
    created_at: datetime


class TraitOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    text: str
    confidence: float


class MemoryListResponse(BaseModel):
    memories: list[MemoryOut]
    traits: list[TraitOut]