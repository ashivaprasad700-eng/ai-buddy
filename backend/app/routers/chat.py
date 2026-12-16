import json
import shutil
import threading
import time
import uuid
from pathlib import Path
from fastapi import APIRouter, Depends, HTTPException, UploadFile, File
from fastapi.responses import StreamingResponse, FileResponse
from pydantic import BaseModel
from sqlalchemy import select, func, delete
from sqlalchemy.orm import Session
from ..core.security import get_current_user
from ..database import get_db, SessionLocal
from ..edit_models import SupersededMessage, ensure_edit_tables
from ..models import (
    User,
    Chat,
    Message,
    Memory,
    BuddyProfile,
    Attachment,
    utcnow,
)
from ..schemas import (
    ChatCreate,
    ChatUpdate,
    ChatOut,
    MessageIn,
    MessageOut,
    EditIn,
    RetryIn,
)
from ..services import llm, memory_service, memory_extractor
from ..services.attachments import (
    MAX_FILES_PER_MESSAGE,
    MAX_FILE_SIZE,
    PPTX_MIME,
    UPLOAD_DIR,
    detect_type,
    extract_text,
    bounded_attachment_context,
)
from ..services.prompt_builder import build_system_prompt
from ..services.safety import check_distress
router = APIRouter(prefix="/chats", tags=["chat"])
try:
    ensure_edit_tables()
except Exception as _error:  # pragma: no cover
    print(f"[EDIT TABLE] could not create superseded_messages: {_error}")
MAX_EDIT_CHARS = 20000
ATTACHMENT_ONLY_TEXT = (
    "Here are the files I am sharing with you. "
    "Please read their actual content below and be ready to answer "
    "questions about what they say."
)
# ───────────── one generation per chat (lease based) ─────────────
# A lease expires on its own, so a client that disconnects before the stream
# starts can never block a chat forever.
CHAT_LEASE_SECONDS = 180
_guard = threading.Lock()
_active: dict[int, tuple[str, float]] = {}
def acquire_chat(chat_id: int) -> str | None:
    now = time.monotonic()
    with _guard:
        current = _active.get(chat_id)
        if current and current[1] > now:
            return None
        token = uuid.uuid4().hex
        _active[chat_id] = (token, now + CHAT_LEASE_SECONDS)
        return token
def release_chat(chat_id: int, token: str) -> None:
    with _guard:
        current = _active.get(chat_id)
        if current and current[0] == token:
            del _active[chat_id]
BUSY_MESSAGE = "Nova is already replying in this chat. Try again when it finishes."
def stream_frame(payload: dict) -> str:
    return json.dumps(
        payload,
        ensure_ascii=False,
        separators=(",", ":"),
    ) + "\n"
def get_user_chat(db: Session, user: User, chat_id: int) -> Chat:
    chat = db.scalar(
        select(Chat).where(
            Chat.id == chat_id,
            Chat.user_id == user.id,
        )
    )
    if not chat:
        raise HTTPException(404, "Chat not found")
    return chat
def attachment_out(db: Session, attachment: Attachment) -> dict:
    return {
        "id": attachment.id,
        "original_name": attachment.original_name,
        "mime_type": attachment.mime_type,
        "kind": attachment.kind,
        "size": attachment.size,
        "extracted_text": (
            attachment.extracted_text
            if attachment.kind in ("pdf", "text", "pptx")
            else None
        ),
        "retrieval_url": (
            f"/chats/{attachment.chat_id}/attachments/{attachment.id}"
        ),
    }
def message_out(db: Session, message: Message) -> dict:
    return {
        "id": message.id,
        "role": message.role,
        "content": message.content,
        "type": message.type,
        "transcript": message.transcript,
        "duration": message.duration,
        "memories_used": message.memories_used,
        "created_at": message.created_at,
        "attachments": [
            attachment_out(db, attachment)
            for attachment in message.attachments
        ],
    }
def make_title(text: str) -> str:
    text = " ".join(text.split())
    return text[:40] + ("…" if len(text) > 40 else "")
def _role(message):
    if isinstance(message, dict):
        return message.get("role")
    return getattr(message, "role", None)
def drop_unanswered(history):
    """Drop earlier consecutive user messages that received no reply."""
    cleaned = []
    for index, message in enumerate(history):
        next_message = (
            history[index + 1]
            if index + 1 < len(history)
            else None
        )
        if (
            _role(message) == "user"
            and next_message is not None
            and _role(next_message) == "user"
        ):
            continue
        cleaned.append(message)
    return cleaned
# ───────────── edit support: superseded messages ─────────────
def superseded_ids(db: Session, chat_id: int) -> set[int]:
    return set(
        db.scalars(
            select(SupersededMessage.message_id).where(
                SupersededMessage.chat_id == chat_id
            )
        ).all()
    )
def active_messages_after(db: Session, chat_id: int, message_id: int):
    """Messages after message_id that were not replaced by an edit."""
    hidden = superseded_ids(db, chat_id)
    rows = db.scalars(
        select(Message)
        .where(Message.chat_id == chat_id, Message.id > message_id)
        .order_by(Message.id.asc())
    ).all()
    return [m for m in rows if m.id not in hidden]
def history_from_rows(rows) -> list[dict]:
    """Rows are oldest-first. Only the NEWEST six attachment messages keep files."""
    items = []
    attachment_message_count = 0
    for m in reversed(rows):
        if not m.content:
            continue
        item = {"role": m.role, "content": m.content}
        if m.role == "user" and attachment_message_count < 6:
            attachments = m.attachments[:4]
            if attachments:
                attachment_message_count += 1
                item["attachments"] = [
                    {
                        "original_name": a.original_name,
                        "mime_type": a.mime_type,
                        "kind": a.kind,
                        "extracted_text": a.extracted_text,
                        "storage_name": a.storage_name,
                    }
                    for a in attachments
                ]
                context = bounded_attachment_context(attachments)
                if context:
                    item["content"] = f'{item["content"]}\n\n{context}'
        items.append(item)
    items.reverse()
    return items
def get_active_history(
    db: Session,
    chat_id: int,
    until_message_id: int | None = None,
    limit: int = 40,
) -> list[dict]:
    """Bounded history without messages replaced by an edit."""
    hidden = superseded_ids(db, chat_id)
    query = select(Message).where(Message.chat_id == chat_id)
    if until_message_id is not None:
        query = query.where(Message.id <= until_message_id)
    if hidden:
        query = query.where(Message.id.not_in(hidden))
    rows = db.scalars(
        query.order_by(Message.id.desc()).limit(limit)
    ).all()
    rows.reverse()
    return history_from_rows(rows)
def _memory_hits(db: Session, user: User, content: str, attachments: list):
    memory_texts: list[str] = []
    memories_used_ids: list[int] = []
    try:
        has_memories = db.scalar(
            select(func.count(Memory.id)).where(
                Memory.user_id == user.id
            )
        )
        if has_memories:
            memory_query = content or (
                " ".join(
                    f"{attachment.original_name} "
                    f"{bounded_attachment_context([attachment])}"
                    for attachment in attachments
                )
                or "shared attachment"
            )
            relevant = memory_service.search_memories(
                db,
                user.id,
                memory_query,
                top_k=5,
            )
            memory_texts = [memory.text for memory in relevant]
            memories_used_ids = [memory.id for memory in relevant]
    except Exception as error:
        print(
            f"[MEMORY SEARCH FAILED] "
            f"{type(error).__name__}: {error} - "
            "continuing without memories"
        )
        db.rollback()
        return [], []
    return memory_texts, memories_used_ids
def save_assistant_reply(
    chat_id: int,
    user_id: int,
    reply: str,
    memories_used_ids: list[int],
) -> int:
    with SessionLocal() as session:
        assistant = Message(
            chat_id=chat_id,
            role="assistant",
            content=reply,
            type="text",
            memories_used=memories_used_ids,
        )
        session.add(assistant)
        session.flush()
        assistant_id = assistant.id
        chat_row = session.get(Chat, chat_id)
        if chat_row:
            chat_row.updated_at = utcnow()
        buddy = session.scalar(
            select(BuddyProfile).where(
                BuddyProfile.user_id == user_id
            )
        )
        if buddy:
            buddy.bond_xp += 1
            buddy.bond_level = 1 + buddy.bond_xp // 20
        session.commit()
        memory_extractor.extract_async(user_id, chat_id)
    return assistant_id
def generate_frames(
    system: str,
    history: list[dict],
    chat_id: int,
    user_id: int,
    memories_used_ids: list[int],
    user_message_id: int,
    token: str,
    initial_frames: list[dict] | None = None,
):
    parts: list[str] = []
    try:
        for frame in initial_frames or []:
            yield stream_frame(frame)
        for piece in llm.stream_chat(system, history):
            parts.append(piece)
            yield stream_frame({"type": "chunk", "text": piece})
        reply = "".join(parts).strip()
        if not reply:
            yield stream_frame(
                {
                    "type": "error",
                    "message": "⚠️ Nova had nothing to say. Try rephrasing.",
                }
            )
            return
        assistant_id = save_assistant_reply(
            chat_id,
            user_id,
            reply,
            memories_used_ids,
        )
        yield stream_frame(
            {
                "type": "done",
                "user_message_id": user_message_id,
                "assistant_message_id": assistant_id,
                "memories_used": memories_used_ids,
                "reply": reply,
            }
        )
    except Exception as error:
        print(f"[LLM ERROR] {type(error).__name__}: {error}")
        yield stream_frame(
            {
                "type": "error",
                "message": llm.explain_error(error),
            }
        )
    finally:
        release_chat(chat_id, token)
def stream_headers(user_message_id: int) -> dict:
    return {
        "Cache-Control": "no-cache",
        "X-Accel-Buffering": "no",
        "X-Nova-Stream": "jsonl",
        "X-User-Message-Id": str(user_message_id),
    }
@router.get("", response_model=list[ChatOut])
def list_chats(
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    return db.scalars(
        select(Chat)
        .where(Chat.user_id == user.id)
        .order_by(Chat.updated_at.desc())
    ).all()
@router.post("", response_model=ChatOut, status_code=201)
def create_chat(
    data: ChatCreate,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    chat = Chat(user_id=user.id, mode=data.mode, title=data.title)
    db.add(chat)
    db.commit()
    db.refresh(chat)
    return chat
@router.patch("/{chat_id}", response_model=ChatOut)
def update_chat(
    chat_id: int,
    data: ChatUpdate,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    chat = get_user_chat(db, user, chat_id)
    if data.mode:
        chat.mode = data.mode
    if data.title:
        chat.title = data.title
    db.commit()
    db.refresh(chat)
    return chat
@router.delete("/{chat_id}", status_code=204)
def delete_chat(
    chat_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    chat = get_user_chat(db, user, chat_id)
    for attachment in chat.attachments:
        path = UPLOAD_DIR / attachment.storage_name
        if path.is_file():
            path.unlink(missing_ok=True)
    db.execute(
        delete(SupersededMessage).where(
            SupersededMessage.chat_id == chat.id
        )
    )
    # Doubt threads are removed by the Chat.doubt_threads cascade.
    db.delete(chat)
    db.commit()
@router.get("/{chat_id}/messages", response_model=list[MessageOut])
def get_messages(
    chat_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    chat = get_user_chat(db, user, chat_id)
    return [message_out(db, message) for message in chat.messages]
@router.get("/{chat_id}/superseded")
def list_superseded(
    chat_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """IDs of messages replaced by an edit (shown as earlier versions)."""
    chat = get_user_chat(db, user, chat_id)
    return {"message_ids": sorted(superseded_ids(db, chat.id))}
@router.post("/{chat_id}/attachments")
def upload_attachments(
    chat_id: int,
    files: list[UploadFile] = File(...),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    chat = get_user_chat(db, user, chat_id)
    if len(files) > MAX_FILES_PER_MESSAGE:
        raise HTTPException(
            422,
            f"A message can include at most "
            f"{MAX_FILES_PER_MESSAGE} files.",
        )
    pending_count = db.scalar(
        select(func.count(Attachment.id)).where(
            Attachment.chat_id == chat.id,
            Attachment.message_id.is_(None),
        )
    )
    if pending_count + len(files) > MAX_FILES_PER_MESSAGE:
        raise HTTPException(
            422,
            f"A message can include at most "
            f"{MAX_FILES_PER_MESSAGE} files.",
        )
    created = []
    saved_paths = []
    try:
        for upload in files:
            data = upload.file.read(MAX_FILE_SIZE + 1)
            if len(data) > MAX_FILE_SIZE:
                raise HTTPException(
                    413,
                    f"{upload.filename or 'File'} exceeds "
                    "the 10 MB size limit.",
                )
            mime, kind = detect_type(
                upload.filename or "",
                upload.content_type or "",
                data,
            )
            extracted = extract_text(mime, data)
            extensions = {
                "image/jpeg": ".jpg",
                "image/png": ".png",
                "image/webp": ".webp",
                "application/pdf": ".pdf",
                "text/plain": ".txt",
                PPTX_MIME: ".pptx",
            }
            storage_name = f"{uuid.uuid4().hex}{extensions[mime]}"
            path = UPLOAD_DIR / storage_name
            path.write_bytes(data)
            saved_paths.append(path)
            original_name = (upload.filename or "attachment")[:255]
            attachment = Attachment(
                chat_id=chat.id,
                original_name=original_name,
                storage_name=storage_name,
                mime_type=mime,
                kind=kind,
                size=len(data),
                extracted_text=extracted,
            )
            db.add(attachment)
            db.flush()
            created.append(attachment_out(db, attachment))
        db.commit()
        return created
    except Exception:
        db.rollback()
        for path in saved_paths:
            if path.is_file():
                path.unlink(missing_ok=True)
        raise
@router.get("/{chat_id}/attachments/{attachment_id}")
def retrieve_attachment(
    chat_id: int,
    attachment_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    chat = get_user_chat(db, user, chat_id)
    attachment = db.scalar(
        select(Attachment).where(
            Attachment.id == attachment_id,
            Attachment.chat_id == chat.id,
        )
    )
    if not attachment:
        raise HTTPException(404, "Attachment not found")
    path = UPLOAD_DIR / attachment.storage_name
    if not path.is_file():
        raise HTTPException(404, "Attachment file is missing")
    return FileResponse(
        path,
        media_type=attachment.mime_type,
        filename=attachment.original_name,
    )
VOICE_NOTE = (
    "\n\nVOICE MODE: This is a spoken reply. "
    "Write 1-3 short sentences only. "
    "No markdown, no bullet points, no headers, "
    "no code blocks, no lists. "
    "Write naturally as if you are speaking aloud to a friend."
)
@router.post("/{chat_id}/message")
def send_message(
    chat_id: int,
    data: MessageIn,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    chat = get_user_chat(db, user, chat_id)
    content = data.content.strip()
    if not content and not data.attachment_ids:
        raise HTTPException(422, "Message is empty")
    attachments = []
    if data.attachment_ids:
        if len(set(data.attachment_ids)) != len(data.attachment_ids):
            raise HTTPException(422, "Duplicate attachment IDs")
        if len(data.attachment_ids) > MAX_FILES_PER_MESSAGE:
            raise HTTPException(
                422,
                f"A message can include at most "
                f"{MAX_FILES_PER_MESSAGE} files.",
            )
        attachments = db.scalars(
            select(Attachment).where(
                Attachment.id.in_(data.attachment_ids),
                Attachment.chat_id == chat.id,
                Attachment.message_id.is_(None),
            )
        ).all()
        if len(attachments) != len(set(data.attachment_ids)):
            raise HTTPException(
                404,
                "One or more attachments were not found",
            )
    token = acquire_chat(chat.id)
    if token is None:
        raise HTTPException(409, BUSY_MESSAGE)
    try:
        if data.mode:
            chat.mode = data.mode
        if chat.title == "New chat":
            chat.title = make_title(content or "Shared attachments")
        voice_kind = getattr(data, "voice", None) or ""
        user_message = Message(
            chat_id=chat.id,
            role="user",
            content=content or ATTACHMENT_ONLY_TEXT,
            type="text",
        )
        db.add(user_message)
        db.flush()
        saved_user_message_id = user_message.id
        # Link every attachment in this send to the just-saved user message.
        # Without this assignment message_id stays NULL, history_from_rows
        # sees m.attachments == [] and never emits the <<<BEGIN FILE CONTENT>>>
        # block — which is why Nova thought no file was attached.
        for attachment in attachments:
            attachment.message_id = saved_user_message_id
            print(
                f"[ATTACH] chat={chat.id} msg={saved_user_message_id} "
                f"name={attachment.original_name!r} kind={attachment.kind} "
                f"chars={len(attachment.extracted_text or '')}"
            )
        # Garbage-collect any other pending attachments in this chat.
        # The composer always sends every pending file with the message,
        # so anything still unlinked here is an abandoned upload from an
        # earlier failed send. Deleting them clears the per-chat pending
        # count (MAX_FILES_PER_MESSAGE) and removes the orphaned files.
        orphans = db.scalars(
            select(Attachment).where(
                Attachment.chat_id == chat.id,
                Attachment.message_id.is_(None),
            )
        ).all()
        for orphan in orphans:
            path = UPLOAD_DIR / orphan.storage_name
            if path.is_file():
                path.unlink(missing_ok=True)
            db.delete(orphan)
        chat.updated_at = utcnow()
        db.commit()
        memory_texts, memories_used_ids = _memory_hits(
            db,
            user,
            content,
            attachments,
        )
        system = build_system_prompt(
            user,
            chat.mode,
            memories=memory_texts,
            distress=check_distress(content),
            depth=data.depth,
        )
        if voice_kind:
            system += VOICE_NOTE
        history = drop_unanswered(get_active_history(db, chat.id))
        return StreamingResponse(
            generate_frames(
                system,
                history,
                chat.id,
                user.id,
                memories_used_ids,
                saved_user_message_id,
                token,
            ),
            media_type="application/x-ndjson; charset=utf-8",
            headers=stream_headers(saved_user_message_id),
        )
    except Exception:
        release_chat(chat.id, token)
        raise
@router.post("/{chat_id}/messages/{user_message_id}/retry")
def retry_message(
    chat_id: int,
    user_message_id: int,
    data: RetryIn,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """
    Refresh Nova's answer for the latest saved unanswered user message.
    Never creates a new user message.
    """
    chat = get_user_chat(db, user, chat_id)
    user_message = db.scalar(
        select(Message).where(
            Message.id == user_message_id,
            Message.chat_id == chat.id,
            Message.role == "user",
        )
    )
    if not user_message:
        raise HTTPException(404, "User message not found")
    token = acquire_chat(chat.id)
    if token is None:
        raise HTTPException(409, BUSY_MESSAGE)
    try:
        if user_message.id in superseded_ids(db, chat.id):
            raise HTTPException(
                409,
                "This message was replaced by an edit.",
            )
        if active_messages_after(db, chat.id, user_message.id):
            raise HTTPException(
                409,
                "This message already has a reply. Refresh is only available "
                "for the latest unanswered message.",
            )
        attachments = list(user_message.attachments)
        content = (user_message.content or "").strip()
        if not content and not attachments:
            raise HTTPException(422, "Message is empty")
        memory_texts, memories_used_ids = _memory_hits(
            db,
            user,
            content,
            attachments,
        )
        system = build_system_prompt(
            user,
            chat.mode,
            memories=memory_texts,
            distress=check_distress(content),
            depth=data.depth,
        )
        if user_message.type == "voice":
            system += VOICE_NOTE
        history = drop_unanswered(
            get_active_history(db, chat.id, until_message_id=user_message.id)
        )
        return StreamingResponse(
            generate_frames(
                system,
                history,
                chat.id,
                user.id,
                memories_used_ids,
                user_message.id,
                token,
            ),
            media_type="application/x-ndjson; charset=utf-8",
            headers=stream_headers(user_message.id),
        )
    except Exception:
        release_chat(chat.id, token)
        raise
@router.post("/{chat_id}/messages/{user_message_id}/edit")
def edit_message(
    chat_id: int,
    user_message_id: int,
    data: EditIn,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """
    Edit the LATEST typed user message.
    The old message and Nova's old answer are kept (so doubts about that
    answer stay valid) and marked as superseded. A new user message with the
    edited text and copies of the attachments is saved, and a fresh answer
    is generated from it.
    """
    chat = get_user_chat(db, user, chat_id)
    new_content = data.content.strip()
    if len(new_content) > MAX_EDIT_CHARS:
        raise HTTPException(422, "That message is too long.")
    old_user = db.scalar(
        select(Message).where(
            Message.id == user_message_id,
            Message.chat_id == chat.id,
            Message.role == "user",
        )
    )
    if not old_user:
        raise HTTPException(404, "User message not found")
    if old_user.type != "text":
        raise HTTPException(
            422,
            "Only typed messages can be edited.",
        )
    token = acquire_chat(chat.id)
    if token is None:
        raise HTTPException(409, BUSY_MESSAGE)
    copied_paths: list[Path] = []
    committed = False
    try:
        if old_user.id in superseded_ids(db, chat.id):
            raise HTTPException(
                409,
                "This message was already replaced by an edit.",
            )
        later = active_messages_after(db, chat.id, old_user.id)
        if len(later) > 1 or (later and later[0].role != "assistant"):
            raise HTTPException(
                409,
                "Only the latest message can be edited.",
            )
        old_reply = later[0] if later else None
        old_attachments = list(old_user.attachments)
        if not new_content and not old_attachments:
            raise HTTPException(422, "Message is empty")
        stored_content = new_content or ATTACHMENT_ONLY_TEXT
        if stored_content == (old_user.content or "").strip():
            raise HTTPException(422, "Nothing was changed.")
        new_user = Message(
            chat_id=chat.id,
            role="user",
            content=stored_content,
            type="text",
        )
        db.add(new_user)
        db.flush()
        new_attachments: list[Attachment] = []
        for source in old_attachments:
            src_path = UPLOAD_DIR / source.storage_name
            if not src_path.is_file():
                raise HTTPException(
                    404,
                    "An attachment file is missing, so this message "
                    "can't be edited.",
                )
            new_name = f"{uuid.uuid4().hex}{Path(source.storage_name).suffix}"
            dst_path = UPLOAD_DIR / new_name
            shutil.copyfile(src_path, dst_path)
            copied_paths.append(dst_path)
            copy = Attachment(
                chat_id=chat.id,
                message_id=new_user.id,
                original_name=source.original_name,
                storage_name=new_name,
                mime_type=source.mime_type,
                kind=source.kind,
                size=source.size,
                extracted_text=source.extracted_text,
            )
            db.add(copy)
            new_attachments.append(copy)
        db.flush()
        replaced_ids = [old_user.id]
        if old_reply is not None:
            replaced_ids.append(old_reply.id)
        for message_id in replaced_ids:
            db.add(
                SupersededMessage(
                    chat_id=chat.id,
                    message_id=message_id,
                    replaced_by_message_id=new_user.id,
                )
            )
        chat.updated_at = utcnow()
        db.commit()
        committed = True
        new_user_id = new_user.id
        attachments_payload = [
            attachment_out(db, attachment) for attachment in new_attachments
        ]
        memory_texts, memories_used_ids = _memory_hits(
            db,
            user,
            new_content,
            new_attachments,
        )
        system = build_system_prompt(
            user,
            chat.mode,
            memories=memory_texts,
            distress=check_distress(new_content),
            depth=data.depth,
        )
        history = drop_unanswered(
            get_active_history(db, chat.id, until_message_id=new_user_id)
        )
        meta = {
            "type": "meta",
            "user_message_id": new_user_id,
            "attachments": attachments_payload,
            "superseded_ids": replaced_ids,
        }
        return StreamingResponse(
            generate_frames(
                system,
                history,
                chat.id,
                user.id,
                memories_used_ids,
                new_user_id,
                token,
                initial_frames=[meta],
            ),
            media_type="application/x-ndjson; charset=utf-8",
            headers=stream_headers(new_user_id),
        )
    except Exception:
        try:
            db.rollback()
        except Exception:
            pass
        if not committed:
            for path in copied_paths:
                path.unlink(missing_ok=True)
        release_chat(chat.id, token)
        raise