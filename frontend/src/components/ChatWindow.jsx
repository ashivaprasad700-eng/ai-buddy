import React, { useEffect, useRef } from "react";
import { Volume2 } from "lucide-react";
import BuddyAvatar from "./BuddyAvatar";
import MessageBubble from "./MessageBubble";
import TypingIndicator from "./TypingIndicator";
import "../styles/chat.css";
import "../styles/message-actions.css";

const SUGGESTIONS = [
  {
    label: "Explain photosynthesis simply",
    text: "Explain photosynthesis in simple words with one example.",
  },
  {
    label: "Help me plan my study",
    text: "Help me make a simple study plan for this week.",
  },
  {
    label: "Quiz me on what I learned",
    text: "Ask me three quick questions to test what I learned today.",
  },
  {
    label: "Teach me a topic back",
    text: "Teach me something new and then ask me to explain it back to you.",
    mode: "teachback",
  },
];

function formatDuration(totalSeconds) {
  const n = Number(totalSeconds);
  if (!Number.isFinite(n) || n <= 0) return "";
  const mins = Math.floor(n / 60);
  const secs = Math.round(n % 60);
  return mins > 0 ? `${mins}m ${secs}s` : `${secs}s`;
}

/** A grouped voice-session card (from groupCalls in utils/voice.js). */
function callItemsOf(item) {
  if (!item || item.role) return null;
  const arr = item.messages || item.items || item.entries || item.turns;
  return Array.isArray(arr) ? arr : null;
}

function CallSessionCard({ item }) {
  const items = callItemsOf(item) || [];
  const total =
    item.duration ??
    items.reduce((sum, m) => sum + (Number(m.duration) || 0), 0);
  return (
    <div className="call-card">
      <div className="call-card-head">
        <Volume2 size={15} />
        <span>{item.title || "Voice session"}</span>
        {total > 0 && (
          <span className="call-card-dur">{formatDuration(total)}</span>
        )}
      </div>
      {items.map((m, index) => (
        <div key={m.id ?? m.clientKey ?? index} className="call-line">
          <span className="call-role">{m.role === "user" ? "You" : "Nova"}</span>
          <span>{m.transcript || m.content || ""}</span>
        </div>
      ))}
    </div>
  );
}

function isRealReply(item) {
  if (!item) return false;
  if (callItemsOf(item)) return true;
  if (item.role !== "assistant") return false;
  if (item.pending) return false;
  if (item.failedSend || item.failedRetry || item.unsavedRetry) return false;
  return true;
}

export default function ChatWindow({
  messages = [],
  loading = false,
  userName = "",
  onSuggest,
  onAskDoubt,
  doubtCounts = {},
  activeDoubtId = null,
  onRetry,
  retryingUserId = null,
  onEdit,
  busy = false,
}) {
  const scrollRef = useRef(null);
  const stickRef = useRef(true);

  // Auto-stick to the bottom unless the user scrolled up to read history.
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    if (stickRef.current) el.scrollTop = el.scrollHeight;
  }, [messages, busy, loading]);

  function handleScroll() {
    const el = scrollRef.current;
    if (!el) return;
    stickRef.current =
      el.scrollHeight - el.scrollTop - el.clientHeight < 140;
  }

  let latestUserIndex = -1;
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    const item = messages[i];
    if (item && item.role === "user") {
      latestUserIndex = i;
      break;
    }
  }

  let latestAssistantIndex = -1;
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    const item = messages[i];
    if (
      item &&
      item.role === "assistant" &&
      !item.pending &&
      !item.failedSend &&
      !item.failedRetry &&
      !item.unsavedRetry
    ) {
      latestAssistantIndex = i;
      break;
    }
  }

  const afterLatest =
    latestUserIndex >= 0 ? messages.slice(latestUserIndex + 1) : [];
  const hasReplyAfterLatest = afterLatest.some(isRealReply);
  const canRetryLatest =
    latestUserIndex >= 0 && !busy && !hasReplyAfterLatest;

  const showEmpty = !loading && messages.length === 0;

  return (
    <div className="chat-scroll" ref={scrollRef} onScroll={handleScroll}>
      {showEmpty ? (
        <div className="chat-inner centered">
          <BuddyAvatar size={56} state="idle" />
          <h1 className="empty-title">
            {userName ? `Hi, ${userName}` : "Hi there"}
          </h1>
          <p className="empty-sub">
            Ask a question, drop a file, or just say hi to Nova.
          </p>
          <div className="suggestions">
            {SUGGESTIONS.map((s) => (
              <button
                key={s.label}
                type="button"
                className="suggestion"
                onClick={() => onSuggest?.(s.text, s.mode)}
              >
                {s.label}
              </button>
            ))}
          </div>
        </div>
      ) : (
        <div className="chat-inner">
          {loading && messages.length === 0 && <TypingIndicator />}
          {messages.map((item, index) => {
            if (!item) return null;
            if (callItemsOf(item)) {
              return (
                <CallSessionCard
                  key={item.id ?? item.key ?? `call-${index}`}
                  item={item}
                />
              );
            }
            if (!item.role) return null;
            const isUser = item.role === "user";
            const isLatestUser = index === latestUserIndex;
            const isRetrying =
              retryingUserId !== null &&
              Number(item.id) === Number(retryingUserId);
            const doubtCount =
              item.id != null && doubtCounts[item.id]
                ? doubtCounts[item.id]
                : 0;
            const isActiveDoubt =
              activeDoubtId != null &&
              item.id != null &&
              Number(activeDoubtId) === Number(item.id);
            const isLatestAssistant = index === latestAssistantIndex;
            return (
              <MessageBubble
                key={
                  item.id ?? item.clientKey ?? item.client_id ?? `msg-${index}`
                }
                msg={item}
                isLatestUserMessage={isLatestUser}
                canRetry={canRetryLatest}
                isRetrying={isRetrying}
                hasReply={hasReplyAfterLatest}
                busy={busy}
                onRetry={onRetry}
                onEdit={onEdit}
                onAskDoubt={onAskDoubt}
                doubtCount={doubtCount}
                isActiveDoubt={isActiveDoubt}
                onSuggest={onSuggest}
                showSuggestions={!busy && isLatestAssistant}
              />
            );
          })}
        </div>
      )}
    </div>
  );
}