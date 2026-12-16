import { stripForSpeech } from "./voice";

const synth = typeof window !== "undefined" ? window.speechSynthesis : null;
export const ttsSupported = !!synth;

// ---- voice choice ----
let voices = [];
function loadVoices() {
  voices = synth ? synth.getVoices() : [];
}
if (synth) {
  loadVoices();
  synth.addEventListener?.("voiceschanged", loadVoices);
}

const PREFERRED = [
  "Aria", "Jenny", "Natural", "Google UK English Female",
  "Google US English", "Samantha", "Zira",
];

function pickVoice() {
  if (!voices.length) return null;
  const lang = (navigator.language || "en").slice(0, 2).toLowerCase();
  const same = voices.filter((v) => v.lang.toLowerCase().startsWith(lang));
  const pool = same.length ? same : voices;
  for (const p of PREFERRED) {
    const v = pool.find((x) => x.name.includes(p));
    if (v) return v;
  }
  return pool[0];
}

function splitSentences(text) {
  const parts = text.replace(/([.!?…]+["')\]]*)\s+/g, "$1\u0001").split("\u0001");
  const out = [];
  let buf = "";
  for (const p of parts) {
    buf += (buf ? " " : "") + p;
    if (buf.length >= 40) {
      out.push(buf.trim());
      buf = "";
    }
  }
  if (buf.trim()) out.push(buf.trim());
  return out;
}

// ---- which message is speaking right now (for the bubble's play state) ----
let activeKey = null;
const listeners = new Set();
function setActive(k) {
  if (activeKey !== k) {
    activeKey = k;
    listeners.forEach((l) => l());
  }
}
export const subscribeSpeaking = (l) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
export const getSpeakingKey = () => activeKey;

// ---- queue: speaks sentence by sentence (also avoids Chrome cutting off long text) ----
let currentId = 0;
let currentQueue = null;

export function cancelSpeech() {
  currentId++;
  currentQueue = null;
  setActive(null);
  if (synth) synth.cancel();
}

// push() text as it arrives, then finish().
// onDone fires after the last sentence is spoken. It does NOT fire if cancelled.
export function createSpeechQueue({ onStart, onDone, rate = 1 } = {}) {
  if (!synth) {
    return { push() {}, finish() { onDone?.(); }, cancel() {} };
  }

  const myId = ++currentId;
  let items = [];
  let busy = false;
  let finished = false;
  let started = false;
  let dead = false;
  const alive = () => !dead && myId === currentId;

  const pump = () => {
    if (!alive() || busy) return;
    const text = items.shift();
    if (text === undefined) {
      if (finished) {
        dead = true;
        onDone?.();
      }
      return;
    }
    busy = true;
    const u = new SpeechSynthesisUtterance(text);
    const v = pickVoice();
    if (v) {
      u.voice = v;
      u.lang = v.lang;
    }
    u.rate = rate;
    u.onstart = () => {
      if (!started && alive()) {
        started = true;
        onStart?.();
      }
    };
    const next = () => {
      busy = false;
      pump();
    };
    u.onend = next;
    u.onerror = next;
    synth.speak(u);
  };

  return {
    push(text) {
      const clean = stripForSpeech(text);
      if (!clean) return;
      items.push(...splitSentences(clean));
      pump();
    },
    finish() {
      finished = true;
      pump();
    },
    cancel() {
      dead = true;
      items = [];
      if (myId === currentId) {
        currentQueue = null;
        setActive(null);
        synth.cancel();
      }
    },
  };
}

// Speak a whole message (used by the ▶ button and auto-speak)
export function speak(text, { key = null, onStart, onEnd } = {}) {
  cancelSpeech();
  const q = createSpeechQueue({
    onStart,
    onDone: () => {
      if (currentQueue === q) {
        currentQueue = null;
        setActive(null);
      }
      onEnd?.();
    },
  });
  currentQueue = q;
  setActive(key);
  q.push(text);
  q.finish();
  return q;
}