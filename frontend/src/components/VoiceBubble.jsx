import { useEffect, useState, useSyncExternalStore } from "react";
import ReactMarkdown from "react-markdown";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import { Mic, Play, Square } from "lucide-react";
import Waveform from "./Waveform";
import {
  cancelSpeech, getSpeakingKey, speak, subscribeSpeaking, ttsSupported,
} from "../utils/tts";
import { estimateDuration, fmtTime } from "../utils/voice";

export default function VoiceBubble({ message, isUser }) {
  const [showText, setShowText] = useState(true);
  const speakingKey = useSyncExternalStore(subscribeSpeaking, getSpeakingKey);
  const playing = !isUser && speakingKey === message.id;
  const total = message.duration || estimateDuration(message.content);
  const [elapsed, setElapsed] = useState(0);

  useEffect(() => {
    if (!playing) {
      setElapsed(0);
      return;
    }
    const t0 = Date.now();
    const timer = setInterval(
      () => setElapsed(Math.min(total, (Date.now() - t0) / 1000)),
      120
    );
    return () => clearInterval(timer);
  }, [playing, total]);

  const toggle = () => {
    if (playing) cancelSpeech();
    else speak(message.content, { key: message.id });
  };

  return (
    <div className={`vbubble${isUser ? " user" : ""}`}>
      <div className="vplayer">
        {isUser ? (
          <span className="vmic" title="Voice message">
            <Mic size={16} />
          </span>
        ) : (
          <button
            type="button"
            className="vplay"
            onClick={toggle}
            disabled={!ttsSupported}
            aria-label={playing ? "Stop" : "Play"}
            title={ttsSupported ? "" : "This browser can't speak"}
          >
            {playing ? <Square size={14} /> : <Play size={15} />}
          </button>
        )}
        <Waveform
          seed={message.content}
          progress={playing ? Math.min(0.98, elapsed / total) : 0}
          active={playing}
        />
        <span className="vtime">{fmtTime(playing ? elapsed : total)}</span>
      </div>

      <button type="button" className="vtoggle" onClick={() => setShowText((s) => !s)}>
        {showText ? "Hide text" : "Show text"}
      </button>

      {showText &&
        (isUser ? (
          <div className="vtext">{message.content}</div>
        ) : (
          <div className="md vtext">
            <ReactMarkdown remarkPlugins={[remarkMath]} rehypePlugins={[rehypeKatex]}>
              {message.content}
            </ReactMarkdown>
          </div>
        ))}
    </div>
  );
}