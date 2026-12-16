import { useState } from "react";
import usePomodoro from "../hooks/usePomodoro";

function displayTime(seconds) {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export default function PomodoroTimer({ onSaved }) {
  const [topic, setTopic] = useState("");
  const [focusMinutes, setFocusMinutes] = useState(25);
  const [breakMinutes, setBreakMinutes] = useState(5);

  const { timer, remaining, start, reset, error, saving, saveCompleted } =
    usePomodoro(onSaved);

  const finished = timer && remaining === 0;

  return (
    <section className="study-panel timer-panel">
      <div className="study-section-heading">
        <div>
          <h2>Focus timer</h2>
          <p>One topic, one small session. You’ve got this.</p>
        </div>
      </div>

      <div className="timer-display">{timer ? displayTime(remaining) : "25:00"}</div>

      <p className="timer-label">
        {!timer
          ? "Ready when you are"
          : finished
            ? timer.kind === "focus"
              ? "Focus session complete"
              : "Break complete"
            : `${timer.kind === "focus" ? "Focusing on" : "Taking a break"}: ${timer.topic}`}
      </p>

      {timer?.kind === "focus" && finished && timer.saved && (
        <p className="study-success">Session saved.</p>
      )}

      {saving && <p className="study-muted">Saving session…</p>}
      {error && <p className="study-error">{error}</p>}

      {finished && timer?.kind === "focus" && !timer.saved && !saving && (
        <button className="study-secondary" onClick={saveCompleted}>Retry save</button>
      )}

      {!timer && (
        <div className="timer-form">
          <label>
            Topic
            <input
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              placeholder="What are you working on?"
              maxLength={200}
            />
          </label>

          <div className="timer-options">
            <label>
              Focus minutes
              <input
                type="number"
                min="1"
                max="180"
                value={focusMinutes}
                onChange={(e) => setFocusMinutes(e.target.value)}
              />
            </label>

            <label>
              Break minutes
              <input
                type="number"
                min="1"
                max="60"
                value={breakMinutes}
                onChange={(e) => setBreakMinutes(e.target.value)}
              />
            </label>
          </div>

          <div className="study-actions">
            <button
              className="study-primary"
              onClick={() => start(topic, Math.max(1, Math.min(180, Number(focusMinutes) || 25)), "focus")}
            >
              Start focus
            </button>

            <button
              className="study-secondary"
              onClick={() => start("Break", Math.max(1, Math.min(60, Number(breakMinutes) || 5)), "break")}
            >
              Start break
            </button>
          </div>
        </div>
      )}

      {timer && (
        <button
          className="study-secondary"
          onClick={() => {
            if (finished || window.confirm("Stop this timer? An unfinished session won't be logged.")) {
              reset();
            }
          }}
        >
          {finished ? "New timer" : "Stop timer"}
        </button>
      )}

      <p className="study-note">
        The timer keeps its end time across page changes and refresh. Completed
        focus sessions are saved when you open this page.
      </p>
    </section>
  );
}
