"""Pulls facts and traits out of each chat in a background thread."""
import json
import re
import threading
from pathlib import Path

from sqlalchemy import select

from ..database import SessionLocal
from ..models import Message, Memory, Trait
from . import llm, memory_service

PROMPT_PATH = Path(__file__).resolve().parent.parent / "prompts" / "extractor.txt"


import time

RETRY_DELAYS = [5, 15, 45]  # seconds between retries

def extract_async(user_id: int, chat_id: int):
    """Kick off memory extraction in a daemon thread with retry."""
    print(f"[EXTRACTOR] Starting extraction user={user_id} chat={chat_id}")
    try:
        t = threading.Thread(
            target=_run_with_retry,
            args=(user_id, chat_id),
            daemon=True,
        )
        t.start()
    except Exception as e:
        print(f"[EXTRACTOR] Thread start FAILED: {type(e).__name__}: {e}")


def _run_with_retry(user_id: int, chat_id: int):
    for attempt, delay in enumerate([0] + RETRY_DELAYS):
        if delay:
            print(f"[EXTRACTOR] Retry {attempt} after {delay}s...")
            time.sleep(delay)
        try:
            _run(user_id, chat_id)
            return
        except Exception as e:
            msg = str(e)
            if "503" in msg or "UNAVAILABLE" in msg or "429" in msg or "quota" in msg.lower():
                continue  # retry on temporary errors
            print(f"[EXTRACTOR] Permanent error, giving up: {type(e).__name__}: {e}")
            return
    print("[EXTRACTOR] All retries failed (503/quota). Will try again on next message.")
# ───────── internals ─────────
def _run(user_id: int, chat_id: int):
    try:
        print(f"[EXTRACTOR] Thread running for user={user_id} chat={chat_id}")
        system = PROMPT_PATH.read_text(encoding="utf-8")

        with SessionLocal() as db:
            messages = db.scalars(
                select(Message)
                .where(Message.chat_id == chat_id)
                .order_by(Message.id.desc())
                .limit(12)
            ).all()
            messages.reverse()

            conversation = "\n".join(
                f"{m.role}: {m.content}" for m in messages if m.content
            )
            print(f"[EXTRACTOR] Conversation length: {len(conversation)} chars")
            if len(conversation) < 20:
                print("[EXTRACTOR] Conversation too short, skipping")
                return

            existing_texts = db.scalars(
                select(Memory.text).where(Memory.user_id == user_id)
            ).all()[:50]
            existing_block = "\n".join(f"- {t}" for t in existing_texts) or "(none)"

            prompt = (
                f"EXISTING MEMORIES (do not duplicate these):\n{existing_block}\n\n"
                f"CONVERSATION:\n{conversation}"
            )

            print("[EXTRACTOR] Calling LLM...")
            try:
                raw = llm.generate(system, prompt, temperature=0.1, json_mode=True)
                print(f"[EXTRACTOR] LLM response length: {len(raw)} chars")
            except Exception as e:
                print(f"[EXTRACTOR] LLM ERROR: {type(e).__name__}: {e}")
                return

            data = _parse_json(raw)
            if not data:
                return

            saved = 0
            for mem in data.get("memories", []):
                text = str(mem.get("text", "")).strip()
                if not text:
                    continue
                try:
                    memory_service.save_memory(
                        db,
                        user_id,
                        text=text,
                        category=str(mem.get("category", "event")),
                        importance=max(1, min(10, int(mem.get("importance", 5)))),
                    )
                    saved += 1
                    print(f"[EXTRACTOR] Saved memory: {text[:60]}")
                except Exception as e:
                    print(f"[EXTRACTOR] save_memory ERROR: {e}")

            for trait in data.get("traits", []):
                text = str(trait.get("text", "")).strip()
                if not text:
                    continue
                exists = db.scalar(
                    select(Trait).where(Trait.user_id == user_id, Trait.text == text)
                )
                if not exists:
                    db.add(
                        Trait(
                            user_id=user_id,
                            text=text,
                            confidence=max(0.0, min(1.0, float(trait.get("confidence", 0.5)))),
                        )
                    )
                    print(f"[EXTRACTOR] Saved trait: {text[:60]}")
            db.commit()
            print(f"[EXTRACTOR] DONE. {saved} new memories saved.")

    except Exception as e:
        print(f"[EXTRACTOR] UNEXPECTED ERROR: {type(e).__name__}: {e}")


def _parse_json(raw: str) -> dict | None:
    raw = raw.strip()
    m = re.search(r"```(?:json)?\s*(.+?)```", raw, re.DOTALL)
    if m:
        raw = m.group(1).strip()
    try:
        return json.loads(raw)
    except json.JSONDecodeError:
        pass
    m = re.search(r"\{.*\}", raw, re.DOTALL)
    if m:
        try:
            return json.loads(m.group(0))
        except json.JSONDecodeError:
            pass
    print(f"[EXTRACTOR] Could not parse JSON:\n{raw[:300]}")
    return None