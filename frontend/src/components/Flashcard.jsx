import { useCallback, useEffect, useState } from "react";
import { studyApi } from "../api/novaApi";

export default function Flashcard({ onActivity }) {
  const [topic, setTopic] = useState("");
  const [cards, setCards] = useState([]);
  const [revealed, setRevealed] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      const data = await studyApi.dueCards();
      setCards(data.cards);
    } catch (err) {
      setError(err.message);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function generate(e) {
    e.preventDefault();
    if (!topic.trim()) return;

    setLoading(true);
    setError("");

    try {
      await studyApi.generateCards(topic.trim());
      await load();
      setRevealed(false);
      onActivity?.();
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  async function review(correct) {
    if (!cards.length) return;

    setLoading(true);
    setError("");

    try {
      await studyApi.reviewCard(cards[0].id, correct);
      setCards((current) => current.slice(1));
      setRevealed(false);
      onActivity?.();
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  const card = cards[0];

  return (
    <section className="study-panel">
      <div className="study-section-heading">
        <div>
          <h2>Flashcards</h2>
          <p>Generate a deck, then review cards when they’re due.</p>
        </div>
        <span className="study-pill">{cards.length} due</span>
      </div>

      <form className="study-generate" onSubmit={generate}>
        <input
          value={topic}
          onChange={(e) => setTopic(e.target.value)}
          placeholder="Topic or subject, e.g. cell division"
          maxLength={200}
          required
        />
        <button className="study-primary" disabled={loading}>
          {loading ? "Working…" : "Generate cards"}
        </button>
      </form>

      {error && <p className="study-error">{error}</p>}

      {card ? (
        <>
          <button
            type="button"
            className="flashcard"
            onClick={() => setRevealed((value) => !value)}
          >
            <span className="flashcard-meta">
              {card.topic} · Box {card.box}
            </span>
            <strong>{revealed ? card.back : card.front}</strong>
            <small>{revealed ? "Tap to see question" : "Tap to reveal answer"}</small>
          </button>

          {revealed && (
            <div className="study-actions">
              <button className="study-secondary" disabled={loading} onClick={() => review(false)}>
                Need practice
              </button>
              <button className="study-primary" disabled={loading} onClick={() => review(true)}>
                Got it
              </button>
            </div>
          )}
        </>
      ) : (
        <div className="study-empty">
          No cards due right now. Generate some above or come back later.
        </div>
      )}

      <p className="study-note">
        Correct answers move cards up through five boxes. A missed card returns
        to box 1 and is due again in 10 minutes.
      </p>
    </section>
  );
}
