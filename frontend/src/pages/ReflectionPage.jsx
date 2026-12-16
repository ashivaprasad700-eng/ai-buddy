import { useCallback, useEffect, useState } from "react";
import { Mail, Moon, Sparkles } from "lucide-react";
import BackButton from "../components/BackButton";
import NightRecap from "../components/NightRecap";
import { reflectionApi } from "../api/novaApi";
import "../styles/reflection.css";

export default function ReflectionPage() {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState("");
  const [deleting, setDeleting] = useState(null);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      const data = await reflectionApi.list();
      setItems(data.reflections);
      setError("");
    } catch (err) {
      setError(err.message || "Could not load reflections.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function generate(kind) {
    setGenerating(kind);
    setError("");

    try {
      const result = await reflectionApi.generate(kind);
      setItems((current) => [result, ...current]);
    } catch (err) {
      setError(err.message || "Could not generate the reflection.");
    } finally {
      setGenerating("");
    }
  }

  async function remove(id) {
    if (!window.confirm("Delete this reflection?")) return;

    setDeleting(id);
    setError("");

    try {
      await reflectionApi.remove(id);
      setItems((current) => current.filter((item) => item.id !== id));
    } catch (err) {
      setError(err.message || "Could not delete the reflection.");
    } finally {
      setDeleting(null);
    }
  }

  return (
    <main className="reflection-page">
      <div className="reflection-wrap">
        <header className="reflection-header">
          <BackButton />
          <div>
            <span className="reflection-eyebrow">
              <Sparkles size={14} /> A MOMENT FOR YOU
            </span>
            <h1>Reflections</h1>
            <p>Pause, look back, and take the next step at your own pace.</p>
          </div>
        </header>

        <div className="reflection-options">
          <section className="reflection-option">
            <span className="reflection-option-icon"><Moon size={21} /></span>
            <h2>Night recap</h2>
            <p>A gentle look at today’s recorded study activity and mood check-ins.</p>
            <button
              type="button"
              onClick={() => generate("night")}
              disabled={!!generating}
            >
              {generating === "night" ? "Writing…" : "Create night recap"}
            </button>
          </section>

          <section className="reflection-option">
            <span className="reflection-option-icon"><Mail size={21} /></span>
            <h2>Weekly letter</h2>
            <p>A personal letter based on the past seven days and recent memories.</p>
            <button
              type="button"
              onClick={() => generate("weekly")}
              disabled={!!generating}
            >
              {generating === "weekly" ? "Writing…" : "Create weekly letter"}
            </button>
          </section>
        </div>

        <p className="reflection-privacy">
          When you create a reflection, selected study activity and mood
          check-ins are sent to Gemini. Weekly letters also use recent memories.
          Reflections are saved locally and can be deleted below.
        </p>

        {error && <p className="reflection-error" role="alert">{error}</p>}

        <div className="reflection-history-head">
          <h2>Your reflections</h2>
          <span>Up to 50 recent entries</span>
        </div>

        {loading ? (
          <p className="reflection-muted">Loading your reflections…</p>
        ) : items.length === 0 ? (
          <div className="reflection-empty">
            Your recaps and letters will appear here when you create them.
          </div>
        ) : (
          <div className="reflection-list">
            {items.map((item) => (
              <NightRecap
                key={item.id}
                reflection={item}
                onDelete={remove}
                deleting={deleting === item.id}
              />
            ))}
          </div>
        )}
      </div>
    </main>
  );
}