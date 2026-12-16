import { useCallback, useEffect, useState } from "react";
import { studyApi } from "../api/novaApi";

export default function MistakeJournal() {
  const [mistakes, setMistakes] = useState([]);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(null);

  const load = useCallback(async () => {
    try {
      const data = await studyApi.mistakes();
      setMistakes(data.mistakes);
    } catch (err) {
      setError(err.message);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function toggle(row) {
    setBusy(row.id);
    setError("");

    try {
      const updated = await studyApi.updateMistake(row.id, !row.fixed);
      setMistakes((current) => current.map((item) => item.id === row.id ? updated : item));
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(null);
    }
  }

  async function makeCard(row) {
    setBusy(row.id);
    setError("");
    setMessage("");

    try {
      await studyApi.mistakeToCard(row.id);
      setMessage("Flashcard created. It’s ready in your due cards.");
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(null);
    }
  }

  return (
    <section className="study-panel">
      <div className="study-section-heading">
        <div>
          <h2>Mistake journal</h2>
          <p>Every mistake is a clue about what to practise next.</p>
        </div>
        <span className="study-pill">{mistakes.filter((item) => !item.fixed).length} open</span>
      </div>

      {error && <p className="study-error">{error}</p>}
      {message && <p className="study-success">{message}</p>}

      {!mistakes.length && (
        <div className="study-empty">No mistakes yet. Try a quiz to get started.</div>
      )}

      <div className="mistake-list">
        {mistakes.map((row) => (
          <article className={`mistake-card ${row.fixed ? "is-fixed" : ""}`} key={row.id}>
            <div className="mistake-top">
              <span className="study-pill">{row.topic}</span>
              {row.fixed && <span className="study-success">Fixed</span>}
            </div>

            <h3>{row.question}</h3>
            <p><strong>Your answer:</strong> {row.chosen}</p>
            <p><strong>Correct answer:</strong> {row.correct_answer}</p>
            <p>{row.explanation}</p>

            <div className="study-actions">
              <button
                className="study-secondary"
                disabled={busy === row.id}
                onClick={() => makeCard(row)}
              >
                Make flashcard
              </button>

              <button
                className="study-secondary"
                disabled={busy === row.id}
                onClick={() => toggle(row)}
              >
                {row.fixed ? "Mark open" : "Mark fixed"}
              </button>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
