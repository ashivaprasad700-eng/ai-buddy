import React, { useEffect, useMemo, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import rehypeHighlight from "rehype-highlight";
import "katex/dist/katex.min.css";
import "highlight.js/styles/github-dark.css";
import {
  Check,
  Copy,
  HelpCircle,
  Pencil,
  RefreshCw,
  Share,
  Volume2,
} from "lucide-react";
import TypingIndicator from "./TypingIndicator";
import "../styles/message-actions.css";
import "../styles/nova-visual.css";
import "../styles/code-blocks.css";
import "../styles/suggestions.css";

/* ------------------------------------------------------------------ *
 * Suggestions — a ```suggestions fenced block at the tail of an
 * assistant answer. Stripped from the rendered body; the strings
 * become clickable pills under the bubble.
 * ------------------------------------------------------------------ */

const SUGGEST_LANG_RE =
  /```[ \t]*(suggestions?|follow[-_ ]?ups?|chips|next[-_ ]?steps?)\b[ \t]*\r?\n?/i;

function parseSuggestionList(chunk) {
  const raw = String(chunk || "").trim();
  if (!raw) return [];

  for (const attempt of [raw, repairJson(raw)]) {
    let parsed = null;
    try {
      parsed = JSON.parse(attempt);
    } catch {
      continue;
    }
    const arr = Array.isArray(parsed)
      ? parsed
      : parsed && (parsed.items || parsed.suggestions || parsed.chips);
    if (Array.isArray(arr)) {
      return arr
        .map((v) => {
          if (typeof v === "string") return v;
          if (v && typeof v === "object") {
            return v.text || v.label || v.prompt || v.title || "";
          }
          return "";
        })
        .map((v) => String(v).trim())
        .filter((v) => v.length >= 2 && v.length <= 80)
        .slice(0, 4);
    }
  }

  const out = [];
  const re = /"((?:[^"\\]|\\.)*)"/g;
  let m;
  while ((m = re.exec(raw)) !== null) {
    const val = unescapeJson(m[1]).trim();
    if (!val) continue;
    if (
      ["items", "suggestions", "chips", "text", "label", "prompt", "title"].includes(
        val.toLowerCase()
      )
    ) {
      continue;
    }
    if (val.length < 2 || val.length > 80) continue;
    if (out.includes(val)) continue;
    out.push(val);
    if (out.length >= 3) break;
  }
  return out;
}

function splitSuggestions(text) {
  const src = String(text || "");
  if (!src) return { body: "", suggestions: [] };

  const m = SUGGEST_LANG_RE.exec(src);
  if (m) {
    const start = m.index;
    const afterOpen = start + m[0].length;
    const closeIdx = src.indexOf("```", afterOpen);
    const chunk =
      closeIdx === -1 ? src.slice(afterOpen) : src.slice(afterOpen, closeIdx);
    const body = (
      src.slice(0, start) + (closeIdx === -1 ? "" : src.slice(closeIdx + 3))
    ).replace(/\s+$/, "");
    return { body, suggestions: parseSuggestionList(chunk) };
  }

  const fenceCount = src.split("```").length - 1;
  if (fenceCount % 2 === 1) {
    const idx = src.lastIndexOf("```");
    const after = src.slice(idx + 3);
    if (after.length <= 12) {
      const lang = after.trim().toLowerCase();
      if (lang === "" || "suggestions".startsWith(lang)) {
        return { body: src.slice(0, idx).replace(/\s+$/, ""), suggestions: [] };
      }
    }
  }

  return { body: src, suggestions: [] };
}

/* ------------------------------------------------------------------ *
 * Nova visual — parses a ```nova-visual fenced block into boxes.
 * Two shapes: "steps" (sequence) and "columns" (comparison).
 * ------------------------------------------------------------------ */

const VISUAL_LANGS = new Set([
  "nova-visual",
  "nova_visual",
  "novavisual",
  "nova.visual",
  "nova",
  "visual",
]);

function childrenToText(node) {
  if (node == null || node === false || node === true) return "";
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(childrenToText).join("");
  if (typeof node === "object" && node.props) {
    return childrenToText(node.props.children);
  }
  return "";
}

function unescapeJson(value) {
  try {
    return JSON.parse(`"${value}"`);
  } catch {
    return value;
  }
}

function tryParseJson(text) {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function takeFirstObject(text, start) {
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = start; i < text.length; i += 1) {
    const ch = text[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === "\\") escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') inString = true;
    else if (ch === "{") depth += 1;
    else if (ch === "}") {
      depth -= 1;
      if (depth === 0) return text.slice(start, i + 1);
    }
  }
  return null;
}

function repairJson(text) {
  let s = text.trim();
  const stack = [];
  let inString = false;
  let escaped = false;
  for (let i = 0; i < s.length; i += 1) {
    const ch = s[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === "\\") escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') inString = true;
    else if (ch === "{" || ch === "[") stack.push(ch);
    else if (ch === "}" || ch === "]") stack.pop();
  }
  if (inString) {
    if (escaped) s = s.slice(0, -1);
    s += '"';
  }
  s = s.replace(/,\s*$/, "");
  while (stack.length) {
    const open = stack.pop();
    s += open === "{" ? "}" : "]";
  }
  return s;
}

function normalizeNode(node) {
  if (node == null) return null;
  if (typeof node === "string" || typeof node === "number") {
    return { label: "", value: String(node) };
  }
  if (typeof node !== "object" || Array.isArray(node)) return null;
  const label = node.label ?? node.key ?? node.name ?? node.address ?? "";
  const value = node.value ?? node.text ?? node.byte ?? node.data ?? "";
  if (label === "" && value === "") return null;
  return { label: String(label), value: String(value) };
}

function normalizeVisual(data) {
  if (!data || typeof data !== "object") return null;
  const title =
    typeof data.title === "string"
      ? data.title
      : typeof data.heading === "string"
        ? data.heading
        : "";

  if (Array.isArray(data.columns)) {
    const columns = [];
    for (const col of data.columns) {
      if (!col || typeof col !== "object") continue;
      const nodes = (Array.isArray(col.nodes) ? col.nodes : [])
        .map(normalizeNode)
        .filter(Boolean);
      if (!nodes.length) continue;
      columns.push({
        label: String(col.label ?? col.name ?? ""),
        caption: typeof col.caption === "string" ? col.caption : "",
        nodes,
      });
    }
    if (!columns.length) return null;
    return { title, columns };
  }

  let source = null;
  if (Array.isArray(data.steps)) source = data.steps;
  else if (Array.isArray(data.nodes)) source = [{ nodes: data.nodes }];
  else if (Array.isArray(data)) source = [{ nodes: data }];
  if (!source) return null;

  const steps = [];
  for (const step of source) {
    if (!step) continue;
    let nodes = [];
    let caption = "";
    if (Array.isArray(step)) {
      nodes = step;
    } else if (typeof step === "object") {
      caption =
        typeof step.caption === "string"
          ? step.caption
          : typeof step.title === "string"
            ? step.title
            : "";
      if (Array.isArray(step.nodes)) nodes = step.nodes;
      else if (step.label !== undefined || step.value !== undefined) {
        nodes = [step];
      }
    } else {
      continue;
    }
    const normalized = nodes.map(normalizeNode).filter(Boolean);
    if (!normalized.length) continue;
    steps.push({ caption, nodes: normalized });
  }
  if (!steps.length) return null;
  return { title, steps };
}

function readField(block, names) {
  for (const name of names) {
    const re = new RegExp(
      `"${name}"\\s*:\\s*(?:"((?:[^"\\\\]|\\\\.)*)"|(-?[0-9.]+))`
    );
    const m = re.exec(block);
    if (m) return unescapeJson(m[1] ?? m[2] ?? "");
  }
  return null;
}

function salvageVisual(raw) {
  const blocks = String(raw || "").match(/\{[^{}]*\}/g);
  if (!blocks) return null;
  const nodes = [];
  for (const block of blocks) {
    const label = readField(block, ["label", "key", "name", "address"]);
    const value = readField(block, ["value", "text", "byte"]);
    if (label === null && value === null) continue;
    nodes.push({ label: label ?? "", value: value ?? "" });
  }
  if (!nodes.length) return null;
  const found = (names) => {
    for (const name of names) {
      const re = new RegExp(`"${name}"\\s*:\\s*"((?:[^"\\\\]|\\\\.)*)"`);
      const m = re.exec(raw);
      if (m) return unescapeJson(m[1]);
    }
    return "";
  };
  return {
    title: found(["title", "heading"]),
    steps: [{ caption: found(["caption"]), nodes }],
  };
}

function parseVisual(raw) {
  const text = String(raw || "")
    .replace(/```[a-zA-Z0-9_\-. ]*/g, "")
    .trim();
  if (!text) return null;

  const start = text.indexOf("{");
  if (start === -1) return salvageVisual(text);

  const candidates = [];
  const balanced = takeFirstObject(text, start);
  if (balanced) candidates.push(balanced);
  const end = text.lastIndexOf("}");
  if (end > start) candidates.push(text.slice(start, end + 1));
  candidates.push(text.slice(start));

  for (const candidate of [...new Set(candidates)]) {
    for (const attempt of [candidate, repairJson(candidate)]) {
      const parsed = tryParseJson(attempt);
      if (!parsed) continue;
      const normalized = normalizeVisual(parsed);
      if (normalized) return normalized;
    }
  }
  return salvageVisual(text);
}

function NovaVisual({ data }) {
  if (Array.isArray(data.columns) && data.columns.length) {
    const cols = Math.max(2, Math.min(4, data.columns.length));
    return (
      <div className="nova-visual">
        <div className="nova-visual-tag">Nova visual</div>
        {data.title && <div className="nv-title">{data.title}</div>}
        <div className="nv-columns" data-cols={cols}>
          {data.columns.map((col, i) => (
            <div className="nv-column" key={i}>
              {col.label && <div className="nv-column-label">{col.label}</div>}
              {col.caption && <div className="nv-caption">{col.caption}</div>}
              <div className="nv-nodes">
                {col.nodes.map((node, j) => (
                  <div className="nv-node" key={j}>
                    {node.label && (
                      <span className="nv-node-label">{node.label}</span>
                    )}
                    <span className="nv-node-value">{node.value || "—"}</span>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="nova-visual">
      <div className="nova-visual-tag">Nova visual</div>
      {data.title && <div className="nv-title">{data.title}</div>}
      {data.steps.map((step, stepIndex) => (
        <div className="nv-step" key={stepIndex}>
          {step.caption && <div className="nv-caption">{step.caption}</div>}
          <div className="nv-nodes">
            {step.nodes.map((node, nodeIndex) => (
              <div className="nv-node" key={nodeIndex}>
                {node.label && (
                  <span className="nv-node-label">{node.label}</span>
                )}
                <span className="nv-node-value">{node.value || "—"}</span>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

function VisualFallback({ raw, pending }) {
  return (
    <div className="nova-visual">
      <div className="nova-visual-tag">Nova visual</div>
      {pending ? (
        <div className="nv-note">Drawing…</div>
      ) : (
        <>
          <div className="nv-note">This visual couldn&apos;t be drawn.</div>
          <details className="nv-raw">
            <summary>Show raw text</summary>
            <pre>{raw}</pre>
          </details>
        </>
      )}
    </div>
  );
}

function CodeBlock({ language, raw, children }) {
  const [copied, setCopied] = useState(false);
  const label = language || "text";

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(raw);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* clipboard unavailable */
    }
  }

  return (
    <div className="code-block">
      <div className="code-block-head">
        <span className="code-block-lang">{label}</span>
        <button
          type="button"
          className={`code-block-copy${copied ? " copied" : ""}`}
          onClick={handleCopy}
          aria-label={copied ? "Copied" : "Copy code"}
          title={copied ? "Copied" : "Copy code"}
        >
          {copied ? <Check size={12} /> : <Copy size={12} />}
          <span>{copied ? "Copied" : "Copy"}</span>
        </button>
      </div>
      <pre className="code-block-pre">{children}</pre>
    </div>
  );
}

/* Named export — DoubtPanel.jsx imports this. Strips the suggestions
   block so a doubt never renders raw JSON, but never renders chips. */
export function VisualMessage({ content = "", pending = false }) {
  const text = typeof content === "string" ? content : "";
  const { body } = useMemo(() => splitSuggestions(text), [text]);
  if (pending && !text.trim()) {
    return <TypingIndicator />;
  }
  return (
    <div className="visual-message">
      <ReactMarkdown
        remarkPlugins={[remarkGfm, remarkMath]}
        rehypePlugins={[
          [rehypeHighlight, { ignoreMissing: true, detect: false }],
          rehypeKatex,
        ]}
        components={{
          pre({ children }) {
            const arr = React.Children.toArray(children);
            const codeEl =
              arr.find((node) => React.isValidElement(node)) || arr[0];
            const className = String(codeEl?.props?.className || "");
            const match = /language-([\w.-]+)/.exec(className);
            const lang = (match ? match[1] : "").toLowerCase();
            const raw = childrenToText(codeEl?.props?.children ?? "").replace(
              /\n$/,
              ""
            );

            const fenceIsVisual =
              VISUAL_LANGS.has(lang) ||
              /language-nova[\s_-]?visual/.test(className.toLowerCase());
            const looksVisual =
              /"steps"\s*:/.test(raw) && /"nodes"\s*:/.test(raw);

            if (fenceIsVisual || looksVisual) {
              const data = parseVisual(raw);
              if (data) return <NovaVisual data={data} />;
              if (fenceIsVisual) {
                return <VisualFallback raw={raw} pending={pending} />;
              }
            }
            return (
              <CodeBlock language={lang} raw={raw}>
                {children}
              </CodeBlock>
            );
          },
        }}
      >
        {body}
      </ReactMarkdown>
    </div>
  );
}

/* ── Attachments rendered above a user message ─────────────────── */

function attachmentLabel(att, index) {
  return (
    att.original_name ||
    att.filename ||
    att.name ||
    `Attachment ${index + 1}`
  );
}

function formatSize(bytes) {
  const n = Number(bytes);
  if (!Number.isFinite(n) || n <= 0) return "";
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

function AttachmentList({ attachments }) {
  if (!attachments.length) return null;
  return (
    <div className="sent-attachments">
      {attachments.map((att, index) => {
        const label = attachmentLabel(att, index);
        const mime = String(
          att.mime_type || att.content_type || att.mime || ""
        );
        const kind = String(att.kind || "");
        const isImage =
          kind === "image" ||
          mime.startsWith("image/") ||
          Boolean(att.is_image);
        const url =
          att.retrieval_url || att.url || att.src || att.data_url || null;
        const sizeLabel = formatSize(att.size);
        const title = sizeLabel ? `${label} · ${sizeLabel}` : label;

        if (isImage && url) {
          return (
            <a
              key={att.id ?? index}
              className="sent-image-link"
              href={url}
              target="_blank"
              rel="noreferrer"
              title={title}
            >
              <img className="sent-image" src={url} alt={label} />
            </a>
          );
        }
        return (
          <a
            key={att.id ?? index}
            className="sent-file-card"
            href={url || undefined}
            target="_blank"
            rel="noreferrer"
            title={title}
          >
            <span className="sent-file-name">{label}</span>
          </a>
        );
      })}
    </div>
  );
}

export default function MessageBubble({
  msg = {},
  isLatestUserMessage = false,
  canRetry = false,
  isRetrying = false,
  hasReply = false,
  busy = false,
  onRetry,
  onEdit,
  onAskDoubt,
  doubtCount = 0,
  isActiveDoubt = false,
  onSuggest = null,
  showSuggestions = false,
}) {
  const isUser = msg.role === "user";
  const isAssistant = msg.role === "assistant";
  const isVoice = msg.type === "voice";
  const content = String(msg.content ?? msg.text ?? "");
  const attachments = Array.isArray(msg.attachments) ? msg.attachments : [];
  const pending = Boolean(msg.pending);
  const failed = Boolean(
    msg.failedSend || msg.failedRetry || msg.unsavedRetry
  );
  const superseded = Boolean(msg.superseded);
  const numericId = Number(msg.id);
  const hasSavedId = Number.isInteger(numericId) && numericId > 0;

  const parsed = useMemo(
    () =>
      isAssistant && !isVoice
        ? splitSuggestions(content)
        : { body: content, suggestions: [] },
    [content, isAssistant, isVoice]
  );
  const displayContent = parsed.body;
  const suggestions = parsed.suggestions;

  const [copied, setCopied] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [editText, setEditText] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const textareaRef = useRef(null);

  const showRefresh =
    isUser &&
    isLatestUserMessage &&
    canRetry &&
    hasSavedId &&
    !busy &&
    typeof onRetry === "function";

  const showEdit =
    isUser &&
    isLatestUserMessage &&
    hasSavedId &&
    !busy &&
    !isVoice &&
    !superseded &&
    typeof onEdit === "function";

  async function handleCopy() {
    if (!displayContent) return;
    try {
      await navigator.clipboard.writeText(displayContent);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      /* clipboard unavailable */
    }
  }

  async function handleShare() {
    if (!displayContent) return;
    if (navigator.share) {
      try {
        await navigator.share({ title: "Nova", text: displayContent });
        return;
      } catch {
        /* user cancelled */
      }
    }
    handleCopy();
  }

  function startEdit() {
    setEditText(content);
    setIsEditing(true);
  }

  useEffect(() => {
    if (!isEditing || !textareaRef.current) return;
    const el = textareaRef.current;
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
  }, [isEditing]);

  function cancelEdit() {
    setIsEditing(false);
    setEditText("");
  }

  async function saveEdit() {
    const trimmed = editText.trim();
    if (!trimmed || trimmed === content.trim()) {
      setIsEditing(false);
      return;
    }
    if (
      hasReply &&
      !window.confirm(
        "Edit this message and let Nova answer again? Your previous answer will stay visible above as “Previous answer”."
      )
    ) {
      return;
    }
    setIsSubmitting(true);
    try {
      const request = onEdit(msg, trimmed);
      setIsEditing(false);
      setEditText("");
      await request;
    } catch (err) {
      console.error("Edit failed:", err);
    } finally {
      setIsSubmitting(false);
    }
  }

  function handleEditorKey(event) {
    if (event.key === "Escape") {
      event.preventDefault();
      cancelEdit();
    } else if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      saveEdit();
    }
  }

  const showAssistantMeta =
    isAssistant &&
    !pending &&
    !failed &&
    (Boolean(displayContent) ||
      (hasSavedId && typeof onAskDoubt === "function"));

  const showSuggestionRow =
    isAssistant &&
    !isVoice &&
    !pending &&
    !failed &&
    showSuggestions &&
    suggestions.length > 0 &&
    typeof onSuggest === "function";

  return (
    <div
      className={`msg ${isUser ? "user" : "assistant"}${
        superseded ? " superseded" : ""
      }`}
    >
      <div className="msg-col">
        {superseded && (
          <span className="superseded-label">
            {isUser ? "Earlier version of your message" : "Previous answer"}
          </span>
        )}
        {isEditing ? (
          <div className="msg-editor">
            <textarea
              ref={textareaRef}
              value={editText}
              onChange={(event) => setEditText(event.target.value)}
              onKeyDown={handleEditorKey}
              disabled={isSubmitting}
              rows={Math.min(10, Math.max(2, editText.split("\n").length))}
              maxLength={20000}
              placeholder="Edit your message…"
            />
            <div className="msg-editor-actions">
              <button
                type="button"
                className="msg-editor-btn"
                onClick={cancelEdit}
                disabled={isSubmitting}
              >
                Cancel
              </button>
              <button
                type="button"
                className="msg-editor-btn primary"
                onClick={saveEdit}
                disabled={isSubmitting || !editText.trim()}
              >
                {isSubmitting ? "Sending…" : "Save & resend"}
              </button>
            </div>
          </div>
        ) : (
          <div className="bubble">
            <AttachmentList attachments={attachments} />
            {isVoice ? (
              <div className="voice-row">
                <Volume2 size={15} />
                <span>{msg.transcript || content || "Voice message"}</span>
              </div>
            ) : isUser ? (
              <div className="message-text">{content}</div>
            ) : (
              <VisualMessage content={displayContent} pending={pending} />
            )}
            {failed && (
              <div className="msg-failed-note">
                Nova couldn&apos;t finish this reply.
              </div>
            )}
          </div>
        )}
        {showSuggestionRow && (
          <div
            className="msg-suggestions"
            role="group"
            aria-label="Suggested follow-ups"
          >
            {suggestions.map((s, i) => (
              <button
                key={`${i}-${s}`}
                type="button"
                className="msg-suggestion"
                onClick={() => onSuggest(s)}
                disabled={busy}
                title={s}
              >
                {s}
              </button>
            ))}
          </div>
        )}
        {isUser && !isEditing && (
          <div className="msg-user-actions">
            <button
              type="button"
              className={`msg-icon-btn${copied ? " copied" : ""}`}
              onClick={handleCopy}
              title={copied ? "Copied" : "Copy"}
              aria-label="Copy message"
            >
              {copied ? <Check size={15} /> : <Copy size={15} />}
            </button>
            <button
              type="button"
              className="msg-icon-btn"
              onClick={handleShare}
              title="Share"
              aria-label="Share message"
            >
              <Share size={15} />
            </button>
            {showRefresh && (
              <button
                type="button"
                className="msg-icon-btn"
                onClick={() => onRetry(msg)}
                disabled={isRetrying}
                title="Refresh answer"
                aria-label="Refresh answer"
              >
                <RefreshCw size={15} className={isRetrying ? "spin" : ""} />
              </button>
            )}
            {showEdit && (
              <button
                type="button"
                className="msg-icon-btn"
                onClick={startEdit}
                title="Edit message"
                aria-label="Edit message"
              >
                <Pencil size={15} />
              </button>
            )}
          </div>
        )}
        {showAssistantMeta && (
          <div className="msg-meta">
            <div className="msg-meta-row">
              {displayContent && (
                <button
                  type="button"
                  className={`msg-icon-btn${copied ? " copied" : ""}`}
                  onClick={handleCopy}
                  title={copied ? "Copied" : "Copy reply"}
                  aria-label="Copy reply"
                >
                  {copied ? <Check size={13} /> : <Copy size={13} />}
                </button>
              )}
              {hasSavedId && typeof onAskDoubt === "function" && (
                <button
                  type="button"
                  className={`doubt-btn${isActiveDoubt ? " active" : ""}`}
                  onClick={() => onAskDoubt(msg)}
                  title="Ask a doubt about this reply"
                >
                  <HelpCircle size={13} />
                  <span>Ask doubt</span>
                  {doubtCount > 0 && (
                    <span className="doubt-count">{doubtCount}</span>
                  )}
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}