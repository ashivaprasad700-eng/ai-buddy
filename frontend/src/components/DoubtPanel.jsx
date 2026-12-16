import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowUp, Trash2, X } from "lucide-react";
import { api } from "../api/client";
import { VisualMessage } from "./MessageBubble";
import TypingIndicator from "./TypingIndicator";
import "../styles/doubts.css";
import "../styles/doubt-resize.css";

const MAX_DOUBT_LENGTH = 4000;
const FENCE = "`".repeat(3);

/* ── resizable panel ── */
const WIDTH_KEY = "nova_doubt_width";
const MIN_WIDTH = 340;
const MAX_WIDTH = 760;
const DEFAULT_WIDTH = 420;
const DESKTOP_MIN_PX = 901; // ≤900 px the panel is a full-screen drawer

function clampWidth(value) {
  // Never let the panel eat more than two-thirds of the window.
  const viewportCap = Math.max(
    MIN_WIDTH,
    Math.round(window.innerWidth * 0.66)
  );
  const upper = Math.min(MAX_WIDTH, viewportCap);
  const n = Number(value);
  if (!Number.isFinite(n)) return Math.min(DEFAULT_WIDTH, upper);
  return Math.min(upper, Math.max(MIN_WIDTH, Math.round(n)));
}

function readStoredWidth() {
  try {
    const raw = localStorage.getItem(WIDTH_KEY);
    if (raw !== null) {
      const parsed = Number(raw);
      if (Number.isFinite(parsed)) return clampWidth(parsed);
    }
  } catch {
    /* localStorage unavailable */
  }
  return clampWidth(DEFAULT_WIDTH);
}

function previewText(content) {
  const withoutVisuals = (content || "").replace(
    new RegExp(FENCE + "nova-visual[\\s\\S]*?" + FENCE, "g"),
    " "
  );
  return withoutVisuals
    .replace(/[#*_>`$]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 500);
}

// Keep drag-and-drop events from reaching the main chat's file-drop handler
function stopDrag(event) {
  event.stopPropagation();
}
function stopAndPrevent(event) {
  event.preventDefault();
  event.stopPropagation();
}

export default function DoubtPanel({
  chatId,
  messageId,
  preview,
  onClose,
  onCountChange,
}) {
  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [error, setError] = useState("");
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [reloadTick, setReloadTick] = useState(0);
  const listRef = useRef(null);
  const inputRef = useRef(null);
  const asideRef = useRef(null);
  const aliveRef = useRef(true);

  const [width, setWidth] = useState(readStoredWidth);
  const [isDesktop, setIsDesktop] = useState(
    () => window.matchMedia(`(min-width: ${DESKTOP_MIN_PX}px)`).matches
  );
  const [dragging, setDragging] = useState(false);
  const dragRef = useRef({ active: false, startX: 0, startWidth: DEFAULT_WIDTH });

  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
    };
  }, []);

  /* ── resize plumbing ── */
  useEffect(() => {
    const mq = window.matchMedia(`(min-width: ${DESKTOP_MIN_PX}px)`);
    const onChange = (event) => setIsDesktop(event.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(WIDTH_KEY, String(width));
    } catch {
      /* ignore */
    }
  }, [width]);

  useEffect(() => {
    function onWinResize() {
      setWidth((w) => clampWidth(w));
    }
    window.addEventListener("resize", onWinResize);
    return () => window.removeEventListener("resize", onWinResize);
  }, []);

  // The drag handle is absolutely positioned; make sure the panel is its
  // containing block without clobbering a `position: fixed` drawer rule.
  useEffect(() => {
    const el = asideRef.current;
    if (!el) return;
    if (window.getComputedStyle(el).position === "static") {
      el.style.position = "relative";
    }
  }, []);

  const endDrag = useCallback(() => {
    if (!dragRef.current.active) return;
    dragRef.current.active = false;
    setDragging(false);
    document.body.classList.remove("doubt-resizing");
  }, []);

  useEffect(
    () => () => {
      document.body.classList.remove("doubt-resizing");
    },
    []
  );

  function onResizePointerDown(event) {
    if (!isDesktop) return;
    if (event.button !== undefined && event.button !== 0) return;
    dragRef.current = {
      active: true,
      startX: event.clientX,
      startWidth: width,
    };
    setDragging(true);
    document.body.classList.add("doubt-resizing");
    event.currentTarget.setPointerCapture?.(event.pointerId);
    event.preventDefault();
  }

  function onResizePointerMove(event) {
    if (!dragRef.current.active) return;
    const { startX, startWidth } = dragRef.current;
    // Panel is docked right, so dragging left grows it.
    setWidth(clampWidth(startWidth + (startX - event.clientX)));
  }

  function onResizePointerUp(event) {
    if (!dragRef.current.active) return;
    try {
      event.currentTarget.releasePointerCapture?.(event.pointerId);
    } catch {
      /* ignore */
    }
    endDrag();
  }

  function onResizeKey(event) {
    if (!isDesktop) return;
    const step = 24;
    if (event.key === "ArrowLeft") {
      event.preventDefault();
      setWidth((w) => clampWidth(w + step));
    } else if (event.key === "ArrowRight") {
      event.preventDefault();
      setWidth((w) => clampWidth(w - step));
    } else if (event.key === "Home") {
      event.preventDefault();
      setWidth(clampWidth(MAX_WIDTH));
    } else if (event.key === "End") {
      event.preventDefault();
      setWidth(clampWidth(MIN_WIDTH));
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      setWidth(clampWidth(DEFAULT_WIDTH));
    }
  }

  function resetWidth() {
    setWidth(clampWidth(DEFAULT_WIDTH));
  }

  /* ── thread loading ── */
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setLoadError("");
    api
      .getDoubtThread(chatId, messageId)
      .then((thread) => !cancelled && setMessages(thread.messages || []))
      .catch((e) => !cancelled && setLoadError(e.message))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [chatId, messageId, reloadTick]);

  useEffect(() => {
    function onKey(event) {
      if (event.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages, sending, loading]);

  useEffect(() => {
    if (loading || sending || loadError) return;
    if (window.matchMedia("(min-width: 901px)").matches) {
      inputRef.current?.focus();
    }
  }, [loading, sending, loadError]);

  async function submit() {
    const content = draft.trim();
    if (!content || sending || loading || loadError) return;
    setSending(true);
    setError("");
    try {
      const res = await api.askDoubt(chatId, messageId, content);
      onCountChange?.(chatId, messageId, res.doubt_count);
      if (!aliveRef.current) return;
      setMessages((prev) => [...prev, ...res.messages]);
      setDraft("");
    } catch (e) {
      if (aliveRef.current) setError(e.message || "Something went wrong");
    } finally {
      if (aliveRef.current) setSending(false);
    }
  }

  async function clearThread() {
    if (!messages.length || sending) return;
    if (!window.confirm("Clear this doubt thread? This can't be undone.")) return;
    try {
      await api.clearDoubtThread(chatId, messageId);
      setMessages([]);
      setError("");
      onCountChange?.(chatId, messageId, 0);
    } catch (e) {
      setError(e.message || "Couldn't clear the thread");
    }
  }

  function onKeyDown(event) {
    if (
      event.key === "Enter" &&
      !event.shiftKey &&
      !event.nativeEvent.isComposing
    ) {
      event.preventDefault();
      submit();
    }
  }

  const quote = previewText(preview);

  const asideStyle = isDesktop
    ? {
        width: `${width}px`,
        minWidth: `${MIN_WIDTH}px`,
        maxWidth: "66vw",
        flex: "0 0 auto",
      }
    : undefined;

  return (
    <aside
      ref={asideRef}
      className="doubt-panel"
      style={asideStyle}
      aria-label="Doubt thread"
      onDragEnter={stopDrag}
      onDragLeave={stopDrag}
      onDragOver={stopAndPrevent}
      onDrop={stopAndPrevent}
    >
      {isDesktop && (
        <div
          className={`doubt-resize${dragging ? " dragging" : ""}`}
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize doubt panel"
          aria-valuemin={MIN_WIDTH}
          aria-valuemax={Math.min(MAX_WIDTH, Math.round(window.innerWidth * 0.66))}
          aria-valuenow={Math.round(width)}
          tabIndex={0}
          title="Drag to resize · double-click to reset"
          onPointerDown={onResizePointerDown}
          onPointerMove={onResizePointerMove}
          onPointerUp={onResizePointerUp}
          onPointerCancel={onResizePointerUp}
          onKeyDown={onResizeKey}
          onDoubleClick={resetWidth}
        />
      )}
      <header className="doubt-head">
        <button
          className="icon-btn doubt-back"
          onClick={onClose}
          aria-label="Back to chat"
        >
          <ArrowLeft size={18} />
        </button>
        <div className="doubt-head-text">
          <div className="doubt-title">Ask a doubt</div>
          <div className="doubt-sub">About one reply from Nova</div>
        </div>
        <button
          className="icon-btn"
          onClick={clearThread}
          disabled={!messages.length || sending}
          aria-label="Clear doubt thread"
          title="Clear this thread"
        >
          <Trash2 size={16} />
        </button>
        <button
          className="icon-btn doubt-close"
          onClick={onClose}
          aria-label="Close doubt thread"
        >
          <X size={18} />
        </button>
      </header>
      {quote && (
        <div className="doubt-quote">
          <div className="doubt-quote-label">Nova&apos;s reply</div>
          <p>{quote}</p>
        </div>
      )}
      <div className="doubt-list" ref={listRef}>
        {loading && <div className="doubt-hint">Loading…</div>}
        {!loading && loadError && (
          <div className="doubt-hint">
            <p>{loadError}</p>
            <button
              className="doubt-retry"
              onClick={() => setReloadTick((n) => n + 1)}
            >
              Try again
            </button>
          </div>
        )}
        {!loading && !loadError && messages.length === 0 && !sending && (
          <div className="doubt-hint">
            Not clear about something in this reply? Ask here. Nova will check
            whether the reply already covers it, point to the part, and explain
            it further. Your main chat stays unchanged.
          </div>
        )}
        {!loading &&
          !loadError &&
          messages.map((m) => (
            <div
              key={m.id}
              className={`doubt-msg ${m.role === "user" ? "user" : "assistant"}`}
            >
              <div className="doubt-bubble">
                {m.role === "user" ? (
                  <div className="message-text">{m.content}</div>
                ) : (
                  <VisualMessage content={m.content} pending={false} />
                )}
              </div>
            </div>
          ))}
        {sending && (
          <div className="doubt-msg assistant">
            <div className="doubt-bubble">
              <TypingIndicator />
            </div>
          </div>
        )}
      </div>
      <div className="doubt-compose">
        {error && <div className="doubt-error">{error}</div>}
        <div className="doubt-compose-box">
          <textarea
            ref={inputRef}
            rows={2}
            value={draft}
            maxLength={MAX_DOUBT_LENGTH}
            disabled={sending || loading || Boolean(loadError)}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={onKeyDown}
            placeholder="What's unclear about this reply?"
          />
          <button
            className="send-btn"
            onClick={submit}
            disabled={!draft.trim() || sending || loading || Boolean(loadError)}
            aria-label="Send doubt"
          >
            <ArrowUp size={18} />
          </button>
        </div>
        <div className="doubt-note">
          Your doubt and this reply are sent to Gemini to answer. Original
          attachments aren&apos;t included.
        </div>
      </div>
    </aside>
  );
}