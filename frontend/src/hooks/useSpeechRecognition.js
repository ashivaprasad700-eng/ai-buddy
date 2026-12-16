import { useCallback, useEffect, useRef, useState } from "react";

const SR =
  typeof window !== "undefined"
    ? window.SpeechRecognition || window.webkitSpeechRecognition
    : null;

export const recognitionSupported = !!SR;

// onFinal(text, seconds): got a transcript
// onError(code): a real error (permission, network, no mic)
// onEnd({text, error}): recognition stopped for any reason
export function useSpeechRecognition({ lang, onFinal, onEnd, onError } = {}) {
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState("");
  const recRef = useRef(null);
  const sessionRef = useRef(null);
  const cb = useRef({});
  cb.current = { onFinal, onEnd, onError };

  const start = useCallback(() => {
    if (!SR || recRef.current) return false;

    const rec = new SR();
    rec.lang = lang || navigator.language || "en-US";
    rec.interimResults = true;
    rec.continuous = false;
    rec.maxAlternatives = 1;

    const s = { final: "", latest: "", firstAt: 0, cancelled: false, error: null };
    sessionRef.current = s;

    rec.onstart = () => setListening(true);

    rec.onresult = (e) => {
      let fin = "";
      let tmp = "";
      for (let i = 0; i < e.results.length; i++) {
        const r = e.results[i];
        if (r.isFinal) fin += r[0].transcript;
        else tmp += r[0].transcript;
      }
      if (!s.firstAt) s.firstAt = Date.now();
      s.final = fin;
      s.latest = (fin + " " + tmp).trim();
      setInterim(s.latest);
    };

    rec.onerror = (e) => {
      s.error = e.error;
    };

    rec.onend = () => {
      if (recRef.current === rec) recRef.current = null;
      setListening(false);
      setInterim("");

      if (s.cancelled) {
        cb.current.onEnd?.();
        return;
      }
      const text = (s.final || s.latest).trim();
      const secs = s.firstAt ? Math.max(1, (Date.now() - s.firstAt) / 1000) : 0;
      const realError =
        s.error && s.error !== "no-speech" && s.error !== "aborted" ? s.error : null;

      if (realError) cb.current.onError?.(realError);
      else if (text) cb.current.onFinal?.(text, secs);
      cb.current.onEnd?.({ text, error: realError });
    };

    recRef.current = rec;
    try {
      rec.start();
    } catch {
      recRef.current = null;
      return false;
    }
    return true;
  }, [lang]);

  // finish now and use what was heard
  const stop = useCallback(() => {
    try {
      recRef.current?.stop();
    } catch {
      /* ignore */
    }
  }, []);

  // throw away what was heard
  const cancel = useCallback(() => {
    const rec = recRef.current;
    if (!rec) return;
    if (sessionRef.current) sessionRef.current.cancelled = true;
    try {
      rec.abort();
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => () => cancel(), [cancel]);

  return { supported: !!SR, listening, interim, start, stop, cancel };
}