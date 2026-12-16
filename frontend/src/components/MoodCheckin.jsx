import { useCallback, useEffect, useState } from "react";
import { studyApi } from "../api/novaApi";

const MOODS = [
  { value: 1, emoji: "😞", label: "Very low" },
  { value: 2, emoji: "😕", label: "Low" },
  { value: 3, emoji: "😐", label: "Okay" },
  { value: 4, emoji: "🙂", label: "Good" },
  { value: 5, emoji: "😄", label: "Great" },
];

export default function MoodCheckin() {
  const [mood, setMood] = useState(null);
  const [note, setNote] = useState("");
  const [history, setHistory] = useState([]);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      const data = await studyApi.moods();
      setHistory(data.checkins);
    } catch (err) {
      setError(err.message);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function submit(e) {
    e.preventDefault();

    if (!mood) {
      setError("Choose how you’re feeling first.");
      return;
    }

    setSaving(true);
    setError("");
    setMessage("");

    try {
      const result = await studyApi.saveMood({ mood, note });
      setMood(null);
      setNote("");

      if (result.mood <= 2 && !result.memory_saved) {
        setMessage("Check-in saved, but the emotion memory could not be saved.");
      } else {
        setMessage("Check-in saved. Thanks for taking a moment for yourself.");
      }

      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="study-panel">
      <div className="study-section-heading">
        <div>
          <h2>Mood check-in</h2>
          <p>How are you feeling right now?</p>
        </div>
      </div>

      <form onSubmit={submit}>
        <div className="mood-options">
          {MOODS.map((item) => (
            <button
              key={item.value}
              type="button"
              className={mood === item.value ? "active" : ""}
              onClick={() => setMood(item.value)}
              aria-pressed={mood === item.value}
              aria-label={`${item.label}, ${item.value} out of 5`}
            >
              <span>{item.emoji}</span>
              <small>{item.label}</small>
            </button>
          ))}
        </div>

        <label className="mood-note">
          Optional note
          <textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Anything you’d like to remember?"
            maxLength={1000}
            rows={3}
          />
        </label>

        <p className="study-note">
          Low moods are also saved as emotion memories, including your note, so
          Nova may refer to them later. You can manage memories from the Memory page.
        </p>

        <button className="study-primary" disabled={saving}>
          {saving ? "Saving…" : "Save check-in"}
        </button>
      </form>

      {error && <p className="study-error">{error}</p>}
      {message && <p className="study-success">{message}</p>}

      <h3 className="history-title">Recent check-ins</h3>

      {!history.length ? (
        <p className="study-muted">Your recent check-ins will appear here.</p>
      ) : (
        <div className="mood-history">
          {history.map((item) => (
            <div key={item.id} title={item.note || "No note"}>
              <span>{MOODS[item.mood - 1]?.emoji}</span>
              <small>{new Date(item.created_at.endsWith("Z") ? item.created_at : `${item.created_at}Z`).toLocaleDateString()}</small>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
