import { useEffect, useState } from "react";
import { Check, Mic, Phone, X } from "lucide-react";
import { useSpeechRecognition } from "../hooks/useSpeechRecognition";
import { cancelSpeech } from "../utils/tts";

const BLOCKED =
  "Microphone is blocked. Click the lock icon in the address bar, allow the microphone, then try again.";
const ERRORS = {
  "not-allowed": BLOCKED,
  "service-not-allowed": BLOCKED,
  "audio-capture": "No microphone found.",
  network: "Can't reach the speech service. Voice needs an internet connection.",
};

// onSend(text, seconds) is called when a voice message is ready.
// onCall() opens call mode.
export default function VoiceControls({ disabled, onSend, onCall }) {
  const [notice, setNotice] = useState("");

  const { supported, listening, interim, start, stop, cancel } = useSpeechRecognition({
    onFinal: (text, secs) => onSend?.(text, secs),
    onError: (code) => setNotice(ERRORS[code] || `Mic error: ${code}`),
  });

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(""), 7000);
    return () => clearTimeout(t);
  }, [notice]);

  const begin = () => {
    cancelSpeech();
    setNotice("");
    start();
  };

  const call = () => {
    cancelSpeech();
    onCall?.();
  };

  const hint = supported ? "" : "Voice needs Chrome, Edge or Safari";

  return (
    <>
      <button
        type="button"
        className="voice-btn"
        onClick={begin}
        disabled={disabled || !supported || listening}
        title={hint || "Send a voice message"}
        aria-label="Voice message"
      >
        <Mic size={18} />
      </button>
      <button
        type="button"
        className="voice-btn"
        onClick={call}
        disabled={disabled || !supported}
        title={hint || "Voice call with Nova"}
        aria-label="Voice call"
      >
        <Phone size={18} />
      </button>

      {(listening || notice) && (
        <div className={`voice-rec ${notice && !listening ? "warn" : ""}`}>
          {listening ? (
            <>
              <span className="rec-dot" />
              <span className="rec-text">{interim || "Listening… speak now"}</span>
              <button type="button" onClick={cancel} title="Cancel" aria-label="Cancel">
                <X size={16} />
              </button>
              <button type="button" className="ok" onClick={stop} title="Send" aria-label="Send">
                <Check size={16} />
              </button>
            </>
          ) : (
            <span className="rec-text">{notice}</span>
          )}
        </div>
      )}
    </>
  );
}