import tempfile
from pathlib import Path

import pytest
from fastapi import HTTPException
from sqlalchemy import create_engine, select
from sqlalchemy.orm import sessionmaker

from app.database import Base
from app.models import User, Chat, Message, Attachment
from app.routers.chat import get_user_chat
from app.services.attachments import detect_type, bounded_attachment_context


@pytest.fixture
def db_session():
    engine = create_engine(
        "sqlite:///:memory:",
        connect_args={"check_same_thread": False},
    )
    Base.metadata.create_all(engine)
    Session = sessionmaker(bind=engine, autocommit=False, autoflush=False)
    with Session() as session:
        yield session


def add_user_and_chat(db, email="owner@example.com"):
    user = User(email=email, password_hash="hash", name="Owner")
    db.add(user)
    db.flush()
    chat = Chat(user_id=user.id, title="Test")
    db.add(chat)
    db.commit()
    return user, chat


def test_file_validation_accepts_supported_and_rejects_mismatch():
    mime, kind = detect_type(
        "photo.png",
        "application/octet-stream",
        b"\x89PNG\r\n\x1a\n" + b"data",
    )
    assert mime == "image/png"
    assert kind == "image"

    with pytest.raises(HTTPException) as exc:
        detect_type("photo.png", "image/png", b"plain text")
    assert exc.value.status_code == 422

    with pytest.raises(HTTPException) as exc:
        detect_type("notes.exe", "application/octet-stream", b"hello")
    assert exc.value.status_code == 422

    with pytest.raises(HTTPException) as exc:
        detect_type("notes.txt", "text/plain", b"\xff\xfe")
    assert exc.value.status_code == 422


def test_attachment_persistence_ownership_and_deletion(db_session):
    owner, chat = add_user_and_chat(db_session)
    message = Message(chat_id=chat.id, role="user", content="Here")
    db_session.add(message)
    db_session.flush()

    with tempfile.TemporaryDirectory() as temp:
        storage = Path(temp) / "generated.bin"
        storage.write_bytes(b"image")
        attachment = Attachment(
            chat_id=chat.id,
            message_id=message.id,
            original_name="photo.png",
            storage_name=storage.name,
            mime_type="image/png",
            kind="image",
            size=5,
        )
        db_session.add(attachment)
        db_session.commit()

        found = db_session.scalar(
            select(Attachment).where(Attachment.message_id == message.id)
        )
        assert found is not None
        assert found.original_name == "photo.png"

        other = User(email="other@example.com", password_hash="hash", name="Other")
        db_session.add(other)
        db_session.commit()
        with pytest.raises(HTTPException) as exc:
            get_user_chat(db_session, other, chat.id)
        assert exc.value.status_code == 404


def test_pdf_no_text_context_is_explicit():
    attachment = Attachment(
        chat_id=1,
        original_name="scan.pdf",
        storage_name="generated.pdf",
        mime_type="application/pdf",
        kind="pdf",
        size=100,
        extracted_text=None,
    )
    context = bounded_attachment_context([attachment])
    assert "no extractable text" in context
    assert "OCR" in context


def test_chat_delete_removes_attachment_row_and_file(db_session, monkeypatch):
    from app.routers import chat as chat_router

    owner, chat = add_user_and_chat(db_session, "delete@example.com")
    with tempfile.TemporaryDirectory() as temp:
        monkeypatch.setattr(chat_router, "UPLOAD_DIR", Path(temp))
        path = Path(temp) / "generated-safe.bin"
        path.write_bytes(b"delete-me")
        attachment = Attachment(
            chat_id=chat.id,
            original_name="file.txt",
            storage_name=path.name,
            mime_type="text/plain",
            kind="text",
            size=9,
            extracted_text="delete-me",
        )
        db_session.add(attachment)
        db_session.commit()

        chat_router.delete_chat(chat.id, db_session, owner)

        assert not path.exists()
        assert db_session.scalar(
            select(Attachment).where(Attachment.chat_id == chat.id)
        ) is None


def test_gemini_image_request_construction(monkeypatch):
    from google.genai import types
    from app.services import llm

    with tempfile.TemporaryDirectory() as temp:
        upload_dir = Path(temp)
        (upload_dir / "safe-generated.bin").write_bytes(b"\x89PNG\r\n\x1a\nimage")
        monkeypatch.setattr(llm, "UPLOAD_DIR", upload_dir)

        contents = llm.build_gemini_contents(
            types,
            [
                {
                    "role": "user",
                    "content": "Describe this",
                    "attachments": [
                        {
                            "kind": "image",
                            "mime_type": "image/png",
                            "storage_name": "safe-generated.bin",
                        }
                    ],
                }
            ],
        )
        assert len(contents) == 1
        assert contents[0].parts[0].text == "Describe this"
        assert contents[0].parts[1].inline_data.mime_type == "image/png"
        assert contents[0].parts[1].inline_data.data.startswith(b"\x89PNG")
