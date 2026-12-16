"""Save, search, and dedupe memories using cosine similarity over numpy."""
import json
import re
from collections import OrderedDict
from concurrent.futures import ThreadPoolExecutor, TimeoutError as FutureTimeout

import numpy as np
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..models import Memory
from . import llm

SIMILARITY_THRESHOLD = 0.85  # above this = duplicate
SEARCH_TIMEOUT = 1.5         # seconds to wait for the query embedding
FALLBACK_COUNT = 3           # top memories used when we skip or time out

# Greetings / filler: not worth an embedding call
_TRIVIAL = re.compile(
    r"^(hi+|hey+|hello+|yo|sup|ok(ay)?|k|thanks?|thank you|thx|cool|nice|lol|hmm+|bye|"
    r"good (morning|night|evening|afternoon)|how are you|how'?s it going|what'?s up)"
    r"[\s!.?,]*$",
    re.IGNORECASE,
)

_pool = ThreadPoolExecutor(max_workers=4)
_cache: "OrderedDict[str, list[float]]" = OrderedDict()
_CACHE_MAX = 128


def _cosine(a: list[float], b: list[float]) -> float:
    va, vb = np.array(a, dtype=np.float32), np.array(b, dtype=np.float32)
    denom = float(np.linalg.norm(va) * np.linalg.norm(vb))
    return float(np.dot(va, vb) / denom) if denom > 0 else 0.0


def _embed(text: str) -> list[float] | None:
    """Plain embedding (used when saving memories, in the background)."""
    try:
        return llm.embed_text(text)
    except Exception as e:
        print(f"[EMBED ERROR] {e}")
        return None


def _cache_put(key: str, emb: list[float]) -> None:
    _cache[key] = emb
    _cache.move_to_end(key)
    while len(_cache) > _CACHE_MAX:
        _cache.popitem(last=False)


def _embed_fast(text: str, timeout: float) -> list[float] | None:
    """Embedding for search: cached, and gives up after `timeout` seconds."""
    key = " ".join(text.lower().split())
    if key in _cache:
        _cache.move_to_end(key)
        return _cache[key]

    fut = _pool.submit(llm.embed_text, text)
    try:
        emb = fut.result(timeout=timeout)
    except FutureTimeout:
        print(f"[MEMORY] embedding took over {timeout}s, using top memories instead")

        def _late(f, k=key):
            try:
                _cache_put(k, f.result())
            except Exception:
                pass

        fut.add_done_callback(_late)
        return None
    except Exception as e:
        print(f"[EMBED ERROR] {e}")
        return None
    _cache_put(key, emb)
    return emb


def save_memory(
    db: Session,
    user_id: int,
    text: str,
    category: str = "event",
    importance: int = 5,
) -> Memory:
    """Create a memory (or merge into a duplicate). Returns the Memory row."""
    text = text.strip()
    if not text:
        raise ValueError("Memory text is empty")

    emb = _embed(text)

    # Dedupe against existing memories
    if emb:
        existing = db.scalars(select(Memory).where(Memory.user_id == user_id)).all()
        for m in existing:
            if m.embedding:
                try:
                    sim = _cosine(emb, json.loads(m.embedding))
                except (json.JSONDecodeError, ValueError):
                    continue
                if sim >= SIMILARITY_THRESHOLD:
                    # Merge: keep the stronger version
                    m.importance = max(m.importance, importance)
                    db.commit()
                    db.refresh(m)
                    return m

    memory = Memory(
        user_id=user_id,
        text=text,
        category=category,
        importance=importance,
        embedding=json.dumps(emb) if emb else None,
    )
    db.add(memory)
    db.commit()
    db.refresh(memory)
    return memory


def _top_important(db: Session, user_id: int, k: int) -> list[Memory]:
    return list(
        db.scalars(
            select(Memory)
            .where(Memory.user_id == user_id)
            .order_by(Memory.importance.desc(), Memory.created_at.desc())
            .limit(k)
        ).all()
    )


def search_memories(
    db: Session,
    user_id: int,
    query: str,
    top_k: int = 5,
    min_similarity: float = 0.3,
    timeout: float = SEARCH_TIMEOUT,
) -> list[Memory]:
    """Return the most relevant memories for this query (fast path for chat)."""
    q = query.strip()

    # Greetings and filler: skip the embedding call entirely
    if len(q.split()) <= 2 or _TRIVIAL.match(q):
        return _top_important(db, user_id, FALLBACK_COUNT)

    query_emb = _embed_fast(q, timeout)
    if not query_emb:
        # Slow or failed embedding: still give Nova the most important memories
        return _top_important(db, user_id, FALLBACK_COUNT)

    memories = db.scalars(
        select(Memory)
        .where(Memory.user_id == user_id)
        .order_by(Memory.importance.desc())
    ).all()

    scored: list[tuple[Memory, float]] = []
    for m in memories:
        if m.embedding:
            try:
                sim = _cosine(query_emb, json.loads(m.embedding))
            except (json.JSONDecodeError, ValueError):
                continue
            if sim >= min_similarity:
                scored.append((m, sim))
    scored.sort(key=lambda x: x[1], reverse=True)
    return [m for m, _ in scored[:top_k]]


def get_all_memories(db: Session, user_id: int) -> list[Memory]:
    return db.scalars(
        select(Memory)
        .where(Memory.user_id == user_id)
        .order_by(Memory.importance.desc(), Memory.created_at.desc())
    ).all()


def update_memory(
    db: Session, memory_id: int, user_id: int, **fields
) -> Memory | None:
    memory = db.scalar(
        select(Memory).where(Memory.id == memory_id, Memory.user_id == user_id)
    )
    if not memory:
        return None
    for key, value in fields.items():
        if value is not None and hasattr(memory, key):
            setattr(memory, key, value)
    if "text" in fields and fields["text"]:
        emb = _embed(fields["text"])
        if emb:
            memory.embedding = json.dumps(emb)
    db.commit()
    db.refresh(memory)
    return memory


def delete_memory(db: Session, memory_id: int, user_id: int) -> bool:
    memory = db.scalar(
        select(Memory).where(Memory.id == memory_id, Memory.user_id == user_id)
    )
    if not memory:
        return False
    db.delete(memory)
    db.commit()
    return True