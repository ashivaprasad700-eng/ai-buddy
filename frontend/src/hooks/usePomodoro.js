import { useCallback, useEffect, useState } from "react";
import { studyApi } from "../api/novaApi";

const KEY = "nova_pomodoro_v1";

function readTimer() {
  try {
    return JSON.parse(localStorage.getItem(KEY)) || null;
  } catch {
    return null;
  }
}

function makeToken() {
  return globalThis.crypto?.randomUUID?.()
    || `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export default function usePomodoro(onSaved) {
  const [timer, setTimer] = useState(readTimer);
  const [now, setNow] = useState(Date.now());
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (timer) localStorage.setItem(KEY, JSON.stringify(timer));
    else localStorage.removeItem(KEY);
  }, [timer]);

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const remaining = timer
    ? Math.max(0, Math.ceil((timer.endsAt - now) / 1000))
    : 0;

  const start = useCallback((topic, minutes, kind) => {
    const trimmed = topic.trim();

    if (kind === "focus" && !trimmed) {
      setError("Enter a topic for your focus session.");
      return;
    }

    setError("");
    setNow(Date.now());

    setTimer({
      token: makeToken(),
      topic: trimmed || "Break",
      minutes,
      kind,
      endsAt: Date.now() + minutes * 60 * 1000,
      saved: false,
    });
  }, []);

  const saveCompleted = useCallback(async () => {
    if (!timer || timer.kind !== "focus" || timer.saved || saving) return;

    setSaving(true);
    setError("");

    try {
      await studyApi.saveSession({
        token: timer.token,
        topic: timer.topic,
        minutes: timer.minutes,
      });

      setTimer((current) =>
        current?.token === timer.token ? { ...current, saved: true } : current
      );

      onSaved?.();
    } catch (err) {
      setError(`Session finished, but could not be saved: ${err.message}`);
    } finally {
      setSaving(false);
    }
  }, [timer, saving, onSaved]);

  useEffect(() => {
    if (timer && remaining === 0 && timer.kind === "focus" && !timer.saved && !saving && !error) {
      saveCompleted();
    }
  }, [timer, remaining, saving, error, saveCompleted]);

  const reset = useCallback(() => {
    setTimer(null);
    setError("");
  }, []);

  return { timer, remaining, start, reset, error, saving, saveCompleted };
}
