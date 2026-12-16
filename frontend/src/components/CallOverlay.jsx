import { useCallback, useEffect, useRef, useState } from "react";
import { Mic, MicOff, PhoneOff } from "lucide-react";
import NovaOrb from "./NovaOrb";
import { useSpeechRecognition } from "../hooks/useSpeechRecognition";
import { cancelSpeech, createSpeechQueue } from "../utils/tts";
import { fmtTime, stripForSpeech } from "../utils/voice";

const LABEL = {
  idle: "Starting…",
  listening: "Listening…",
  thinking: "Thinking…",
  speaking: "Nova is speaking",
  paused: "Paused. Tap the orb to talk",
  error: "Tap the orb to try again",
};
const ORB = {
  idle: "idle", listening: "listening", thinking: "thinking",
  speaking: "speaking", paused: "idle", error: "idle",
};
const BLOCKED = "Microphone is blocked. Allow it from the lock icon in the address bar.";
const MIC_ERRORS = {
  "not-allowed": BLOCKED,
  "service-not-allowed": BLOCKED,
  "audio-capture": "No microphone found.",
  network: "Can't reach the speech service. Voice needs internet.",
};

// send(text, mode, opts) comes from useChat. Render this only while a call is open.
export default function CallOverlay({ send, onClose }) {
  const [phase, setPhase] = useState("idle");
  const [caption, setCaption] = useState("");
  const [note, setNote] = useState("");
  const [muted, setMuted] = useState(false);
  const [seconds, setSeconds] = useState(0);

  const aliveRef = useRef(true);
  const phaseRef = useRef("idle");
  const mutedRef = useRef(false);
  const queueRef = useRef(null);
  const spokenRef = useRef(0);
  const silentRef = useRef(0);
  const inflightRef = useRef(null);
  const sendRef = useRef(send);
  sendRef.current = send;

  const go = useCallback((p) => {
    phaseRef.current = p;
    setPhase(p);
  }, []);

  const { supported, interim, start, stop, cancel } = useSpeechRecognition({
    onFinal: (text, secs) => {
      silentRef.current = 0;
      handleUser(text, secs);
    },
    onError: (code) => {
      setNote(MIC_ERRORS[code] || `Mic error: ${code}`);
      go("error");
    },
    onEnd: (info) => {
      if (!aliveRef.current || phaseRef.current !== "listening") return;
      if (info?.text || info?.error) return; // already handled above
      silentRef.current += 1; // heard nothing
      if (silentRef.current >= 4) go("paused");
      else setTimeout(listen, 200);
    },
  });

  function listen() {
    if (!aliveRef.current || mutedRef.current) return;
    setCaption("");
    go("listening");
    start();
  }

  // speak every finished sentence while the reply is still streaming in
  function feed(q, acc) {
    const re = /[.!?…]["')\]]*\s/g;
    let end = 0;
    let m;
    while ((m = re.exec(acc))) end = m.index + m[0].length;
    if (end > spokenRef.current) {
      q.push(acc.slice(spokenRef.current, end));
      spokenRef.current = end;
    }
  }

  async function handleUser(text, secs) {
    go("thinking");
    setCaption("");
    setNote("");

    if (inflightRef.current) await inflightRef.current; // wait for an interrupted reply to finish saving
    if (!aliveRef.current) return;

    spokenRef.current = 0;
    queueRef.current?.cancel();
    const q = createSpeechQueue({
      onStart: () => aliveRef.current && go("speaking"),
      onDone: () => {
        if (!aliveRef.current) return;
        silentRef.current = 0;
        setTimeout(listen, 250);
      },
    });
    queueRef.current = q;

    const p = sendRef.current(text, undefined, {
      voice: "call",
      duration: secs,
      onToken: (acc) => {
        if (!aliveRef.current || queueRef.current !== q) return;
        setCaption(stripForSpeech(acc).slice(-220));
        feed(q, acc);
      },
    });
    inflightRef.current = p;
    const result = await p;
    inflightRef.current = null;

    if (!aliveRef.current || queueRef.current !== q) return;
    if (!result) {
      q.cancel();
      setNote("Couldn't get a reply. Check the backend, then tap the orb.");
      go("error");
      return;
    }
    q.push(result.reply.slice(spokenRef.current));
    q.finish();
  }

  const onOrb = () => {
    const p = phaseRef.current;
    if (p === "listening") {
      stop(); // done talking, send now
    } else if (p === "speaking") {
      queueRef.current?.cancel();
      queueRef.current = null;
      cancelSpeech();
      listen(); // interrupt Nova
    } else if (p === "paused" || p === "error" || p === "idle") {
      silentRef.current = 0;
      mutedRef.current = false;
      setMuted(false);
      setNote("");
      listen();
    }
  };

  const toggleMute = () => {
    const next = !mutedRef.current;
    mutedRef.current = next;
    setMuted(next);
    if (next) {
      if (phaseRef.current === "listening") {
        go("paused");
        cancel();
      }
    } else if (phaseRef.current === "paused") {
      listen();
    }
  };

  // open: start timer + first listen. close: stop everything.
  useEffect(() => {
    aliveRef.current = true;
    const timer = setInterval(() => setSeconds((s) => s + 1), 1000);
    let first;
    if (!supported) {
      setNote("Voice calls need Chrome, Edge or Safari.");
      go("error");
    } else {
      first = setTimeout(listen, 300);
    }
    const onKey = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);

    return () => {
      aliveRef.current = false;
      clearInterval(timer);
      clearTimeout(first);
      window.removeEventListener("keydown", onKey);
      cancel();
      queueRef.current?.cancel();
      cancelSpeech();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const shown = phase === "listening" ? interim || "Say something…" : caption;

  return (
    <div className="call-overlay" role="dialog" aria-label="Voice call with Nova">
      <div className="call-top">
        <span className="call-dot" /> Voice session · {fmtTime(seconds)}
      </div>

      <div className="call-center">
        <NovaOrb state={ORB[phase]} size={210} onClick={onOrb} />
        <div className="call-status">{LABEL[phase]}</div>
        <div className="call-caption">{shown}</div>
        {note && <div className="call-note">{note}</div>}
      </div>

      <div className="call-actions">
        <button
          type="button"
          className={`call-btn ${muted ? "off" : ""}`}
          onClick={toggleMute}
          aria-label={muted ? "Unmute" : "Mute"}
        >
          {muted ? <MicOff size={22} /> : <Mic size={22} />}
        </button>
        <button type="button" className="call-btn end" onClick={onClose} aria-label="End call">
          <PhoneOff size={22} />
        </button>
      </div>
      <div className="call-hint">Tap the orb to interrupt or to finish talking · Esc to end</div>
    </div>
  );
}