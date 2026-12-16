import json
import time
from typing import Iterator
import httpx
from ..config import settings
import queue
import threading
from pathlib import Path
from .attachments import UPLOAD_DIR

class LLMError(Exception):
    """Friendly error that is safe to show to the user."""


# ---------------------------------------------------------------
# Gemini client
# ---------------------------------------------------------------
_gemini_client = None


def _get_gemini():
    global _gemini_client
    if _gemini_client is None:
        if not settings.gemini_api_key:
            raise LLMError(
                "GEMINI_API_KEY is empty. Add it to backend/.env and restart the server."
            )
        from google import genai
        from google.genai import types

        _gemini_client = genai.Client(
            api_key=settings.gemini_api_key,
            http_options=types.HttpOptions(api_version="v1beta"),
        )
    return _gemini_client


# ---------------------------------------------------------------
# Thinking control (speed)
# ---------------------------------------------------------------
# Gemini 3.x models "think" before answering, which delays the first word.
# "minimal" is the fastest. Other values: "low", "medium", "high".
THINKING_LEVEL = "minimal"

# Models that rejected our thinking setting (we stop sending it to them)
_no_thinking: set[str] = set()


def _thinking_config(model: str):
    """Best-effort: returns a ThinkingConfig, or None if not possible."""
    if model in _no_thinking:
        return None
    from google.genai import types

    try:
        if "gemini-2.5" in model:
            if "pro" in model:
                return None  # 2.5 Pro can't turn thinking off
            return types.ThinkingConfig(thinking_budget=0)
        return types.ThinkingConfig(thinking_level=THINKING_LEVEL)
    except Exception:
        # Older google-genai without thinking_level: skip it
        return None


# ---------------------------------------------------------------
# Model fallback chain with cooldowns
# ---------------------------------------------------------------
_cooldown_until: dict[str, float] = {}
RATE_COOLDOWN = 60          # 429 per-minute limit
DAILY_COOLDOWN = 3600       # 429 per-day limit
BUSY_COOLDOWN = 120         # 503 overloaded
GONE_COOLDOWN = 24 * 3600   # 404 model retired / not found


def _status_code(e: Exception):
    code = getattr(e, "code", None)
    if isinstance(code, int):
        return code
    head = str(e)[:20]  # Gemini errors start like "429 RESOURCE_EXHAUSTED"
    for c in (429, 500, 502, 503, 504, 404, 401, 403, 400):
        if str(c) in head:
            return c
    return None


def _classify(e: Exception) -> str:
    """rate / busy / gone: try the next model. skip: try next, no cooldown. fatal: stop."""
    code = _status_code(e)
    low = str(e).lower()
    if code == 429 or "resource_exhausted" in low:
        return "rate"
    if code in (500, 502, 503, 504) or "unavailable" in low or "overloaded" in low:
        return "busy"
    if code == 404 or "no longer available" in low:
        return "gone"
    if code == 400:
        return "skip"
    return "fatal"  # 401/403 bad key, network errors, anything unknown


def _mark(model: str, kind: str, err: Exception) -> None:
    if kind == "rate":
        per_day = "perday" in str(err).lower().replace(" ", "")
        secs = DAILY_COOLDOWN if per_day else RATE_COOLDOWN
    elif kind == "busy":
        secs = BUSY_COOLDOWN
    elif kind == "gone":
        secs = GONE_COOLDOWN
    else:
        secs = 0
    if secs:
        _cooldown_until[model] = time.monotonic() + secs
    print(f"[LLM] {model} -> {kind}, trying next model. ({str(err)[:90]})")


def _models_to_try() -> list[str]:
    chain = settings.gemini_model_chain
    now = time.monotonic()
    ready = [m for m in chain if _cooldown_until.get(m, 0) <= now]
    return ready or chain  # if all are cooling down, try them anyway


HEDGE_AFTER = 2.5   # seconds to wait before also asking the next model


def build_gemini_contents(types, messages: list[dict]) -> list:
    """Construct Gemini multimodal Content objects without making a network call."""
    contents = []
    for message in messages:
        parts = [types.Part(text=message["content"])]
        for attachment in message.get("attachments", []) or []:
            if attachment.get("kind") != "image":
                continue
            path = UPLOAD_DIR / attachment["storage_name"]
            if not path.is_file():
                continue
            parts.append(
                types.Part(
                    inline_data=types.Blob(
                        mime_type=attachment["mime_type"],
                        data=path.read_bytes(),
                    )
                )
            )
        contents.append(
            types.Content(
                role="model" if message["role"] == "assistant" else "user",
                parts=parts,
            )
        )
    return contents


def _gemini_stream(
    system: str,
    messages: list[dict],
    temperature: float,
    json_mode: bool = False,
) -> Iterator[str]:
    from google.genai import types

    client = _get_gemini()
    contents = build_gemini_contents(types, messages)

    def make_config(model: str):
        kwargs = dict(
            system_instruction=system,
            temperature=temperature,
            response_mime_type="application/json" if json_mode else None,
        )
        tc = _thinking_config(model)
        if tc is not None:
            kwargs["thinking_config"] = tc
        return types.GenerateContentConfig(**kwargs)

    q: "queue.Queue" = queue.Queue()
    cancelled: set[str] = set()

    def worker(model: str):
        t0 = time.perf_counter()
        for attempt in (0, 1):
            first = True
            try:
                for chunk in client.models.generate_content_stream(
                    model=model, contents=contents, config=make_config(model)
                ):
                    if model in cancelled:
                        return
                    if chunk.text:
                        if first:
                            print(f"[LLM] {model} first word {time.perf_counter() - t0:.2f}s")
                            first = False
                        q.put((model, "chunk", chunk.text))
                q.put((model, "done", None))
                return
            except Exception as e:
                if (
                    first
                    and attempt == 0
                    and model not in _no_thinking
                    and _status_code(e) == 400
                    and "think" in str(e).lower()
                ):
                    _no_thinking.add(model)
                    print(f"[LLM] {model} rejected the thinking setting, retrying without it")
                    continue
                q.put((model, "error", e))
                return

    pending = list(_models_to_try())
    running: set[str] = set()
    winner = None
    last_err = None
    hedged = False
    hedge_deadline = time.monotonic() + HEDGE_AFTER

    def launch():
        m = pending.pop(0)
        running.add(m)
        threading.Thread(target=worker, args=(m,), daemon=True).start()

    if not pending:
        return
    launch()

    try:
        while True:
            timeout = None
            if winner is None and not hedged and pending and not json_mode:
                timeout = max(0.0, hedge_deadline - time.monotonic())
            try:
                model, kind, val = q.get(timeout=timeout)
            except queue.Empty:
                hedged = True
                print(f"[LLM] {', '.join(running)} slow, also asking {pending[0]}")
                launch()
                continue

            if winner is not None:
                if model != winner:
                    continue
                if kind == "chunk":
                    yield val
                elif kind == "done":
                    return
                else:
                    raise val
                continue

            # nobody has answered yet
            if kind == "chunk":
                winner = model
                cancelled.update(running - {model})
                yield val
            elif kind == "error":
                running.discard(model)
                err_kind = _classify(val)
                if err_kind == "fatal":
                    raise val
                _mark(model, err_kind, val)
                last_err = val
                if not running:
                    if pending:
                        hedged = False
                        hedge_deadline = time.monotonic() + HEDGE_AFTER
                        launch()
                    else:
                        raise last_err
            else:  # "done" with no text
                running.discard(model)
                if not running:
                    if pending:
                        launch()
                    else:
                        return
    finally:
        cancelled.update(settings.gemini_model_chain)

# ---------------------------------------------------------------
# Ollama
# ---------------------------------------------------------------
def _ollama_stream(
    system: str,
    messages: list[dict],
    temperature: float,
    json_mode: bool = False,
) -> Iterator[str]:
    payload = {
        "model": settings.ollama_model,
        "messages": [{"role": "system", "content": system}] + messages,
        "stream": True,
        "keep_alive": "30m",
        "options": {"temperature": temperature},
        "format": "json" if json_mode else "",
    }
    url = f"{settings.ollama_base_url}/api/chat"
    try:
        with httpx.stream(
            "POST", url, json=payload, timeout=httpx.Timeout(120.0, connect=5.0)
        ) as r:
            if r.status_code != 200:
                r.read()
                raise LLMError(f"Ollama error {r.status_code}: {r.text[:200]}")
            for line in r.iter_lines():
                if not line:
                    continue
                data = json.loads(line)
                piece = data.get("message", {}).get("content", "")
                if piece:
                    yield piece
                if data.get("done"):
                    break
    except httpx.ConnectError:
        raise LLMError("Can't reach Ollama. Is it running? (try: ollama serve)")


# ---------------------------------------------------------------
# Public API
# ---------------------------------------------------------------
def explain_error(e: Exception) -> str:
    if isinstance(e, LLMError):
        return str(e)
    msg = str(e)
    low = msg.lower()
    if "429" in msg or "resource_exhausted" in low or "quota" in low:
        return "Rate limit reached on all models (free tier). Wait a minute and try again."
    if "404" in msg or "not_found" in low or "not found" in low:
        return (
            "A Gemini model was not found (it may be retired). "
            "Check GEMINI_MODELS and GEMINI_EMBED_MODEL in .env."
        )
    if "api key" in low or "api_key" in low or "403" in msg or "permission" in low:
        return "The API key was rejected. Check GEMINI_API_KEY in .env and restart the server."
    return msg[:300]


def _chat_provider() -> str:
    return (settings.chat_provider or settings.llm_provider).lower()


def stream_chat(
    system: str,
    messages: list[dict],
    temperature: float = 0.9,
    json_mode: bool = False,
) -> Iterator[str]:
    if _chat_provider() == "ollama":
        started = False
        try:
            for piece in _ollama_stream(system, messages, temperature, json_mode):
                started = True
                yield piece
            return
        except Exception as e:
            if started:
                raise
            print(f"[LLM] Ollama failed ({str(e)[:80]}), trying Gemini instead")
            # fall through to Gemini below

    started = False
    try:
        for piece in _gemini_stream(system, messages, temperature, json_mode):
            started = True
            yield piece
    except Exception as e:
        if started or not settings.ollama_fallback:
            raise
        print(f"[LLM] all Gemini models failed ({str(e)[:80]}), falling back to Ollama")
        yield from _ollama_stream(system, messages, temperature, json_mode)

def generate(
    system: str,
    prompt: str,
    temperature: float = 0.3,
    json_mode: bool = False,
) -> str:
    msgs = [{"role": "user", "content": prompt}]
    return "".join(stream_chat(system, msgs, temperature, json_mode)).strip()


# ---------------------------------------------------------------
# Embeddings
# ---------------------------------------------------------------
def _gemini_embed(text: str) -> list[float]:
    from google.genai import types

    client = _get_gemini()
    result = client.models.embed_content(
        model=settings.gemini_embed_model,
        contents=text,
        config=types.EmbedContentConfig(output_dimensionality=settings.gemini_embed_dims),
    )
    return list(result.embeddings[0].values)


def _ollama_embed(text: str) -> list[float]:
    url = f"{settings.ollama_base_url}/api/embed"
    r = httpx.post(
        url,
        json={"model": settings.ollama_embed_model, "input": text},
        timeout=30.0,
    )
    r.raise_for_status()
    return r.json()["embeddings"][0]


def embed_text(text: str) -> list[float]:
    if settings.llm_provider == "ollama":
        return _ollama_embed(text)
    return _gemini_embed(text)