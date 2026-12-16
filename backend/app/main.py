from contextlib import asynccontextmanager
from datetime import timedelta

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from . import models  # noqa: F401
from . import study_models  # noqa: F401
from . import reflection_models  # noqa: F401
from .config import settings
from .database import Base, engine
from .database import SessionLocal
from .models import Attachment, utcnow
from .services.attachments import UPLOAD_DIR
from sqlalchemy import select
from .routers import (
    auth,
    chat,
    doubts,
    memory,
    profile,
    reflection,
    stats,
    study,
    voice,
)


@asynccontextmanager
async def lifespan(app: FastAPI):
    Base.metadata.create_all(bind=engine)
    cutoff = utcnow() - timedelta(hours=24)
    with SessionLocal() as db:
        orphaned = db.scalars(
            select(Attachment).where(
                Attachment.message_id.is_(None),
                Attachment.created_at < cutoff,
            )
        ).all()
        for attachment in orphaned:
            path = UPLOAD_DIR / attachment.storage_name
            if path.is_file():
                path.unlink(missing_ok=True)
            db.delete(attachment)
        db.commit()
    yield


app = FastAPI(title="Nova API", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.origins_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["X-User-Message-Id"],
)

app.include_router(auth.router)
app.include_router(chat.router)
app.include_router(doubts.router)
app.include_router(memory.router)
app.include_router(profile.router)
app.include_router(reflection.router)
app.include_router(stats.router)
app.include_router(study.router)
app.include_router(voice.router)


@app.get("/")
def root():
    return {"message": "Nova API is running. Open /docs to test it."}


@app.get("/health")
def health():
    return {"status": "ok", "llm_provider": settings.llm_provider}
