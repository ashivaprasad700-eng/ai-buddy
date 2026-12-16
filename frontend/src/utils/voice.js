export function fmtTime(sec) {
  const s = Math.max(0, Math.round(sec || 0));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

// ~155 words per minute
export function estimateDuration(text) {
  const words = (text || "").trim().split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.round((words / 2.6) * 10) / 10);
}

// Turn markdown into something that sounds natural when spoken
export function stripForSpeech(md) {
  return (md || "")
    .replace(/```[\s\S]*?```/g, " (code omitted). ")
    .replace(/\$\$[\s\S]*?\$\$/g, " formula ")
    .replace(/\$[^$\n]+\$/g, " formula ")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/^#{1,6}\s*/gm, "")
    .replace(/^\s*[-*+]\s+/gm, "")
    .replace(/^\s*\d+\.\s+/gm, "")
    .replace(/[*_~>]/g, "")
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/gu, "")
    .replace(/\s+/g, " ")
    .trim();
}

// Same text always gives the same bars, so a bubble looks the same after refresh
export function seededBars(seed, n = 32) {
  let h = 2166136261;
  const str = String(seed || "nova");
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  if (h === 0) h = 1;
  const bars = [];
  for (let i = 0; i < n; i++) {
    h ^= h << 13;
    h ^= h >>> 17;
    h ^= h << 5;
    const r = ((h >>> 0) % 1000) / 1000;
    const envelope = 0.6 + 0.4 * Math.sin((i / n) * Math.PI);
    bars.push(Math.min(1, (0.25 + r * 0.75) * envelope + 0.05));
  }
  return bars;
}

// ---- group consecutive "call" messages into one Voice session card ----
const GAP = 5 * 60 * 1000;

function ts(s) {
  if (!s) return 0;
  const iso = /[zZ]$|[+-]\d\d:?\d\d$/.test(s) ? s : s + "Z";
  const t = Date.parse(iso);
  return Number.isNaN(t) ? 0 : t;
}

export function groupCalls(messages) {
  if (!messages.some((m) => m.type === "call")) return messages;

  const out = [];
  let i = 0;
  while (i < messages.length) {
    const m = messages[i];
    if (m.type !== "call") {
      out.push(m);
      i++;
      continue;
    }
    const run = [m];
    let j = i + 1;
    while (j < messages.length && messages[j].type === "call") {
      const a = ts(messages[j - 1].created_at);
      const b = ts(messages[j].created_at);
      if (a && b && b - a > GAP) break;
      run.push(messages[j]);
      j++;
    }
    out.push({ ...m, callRun: run });
    for (let k = i + 1; k < j; k++) out.push({ ...messages[k], callHidden: true });
    i = j;
  }
  return out;
}