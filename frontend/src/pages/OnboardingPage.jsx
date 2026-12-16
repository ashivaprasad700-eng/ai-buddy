import { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { ArrowLeft, ArrowRight, Check } from "lucide-react";
import { useProfile } from "../context/ProfileContext";
import ChipInput from "../components/ChipInput";

const LEVELS = [
  { id: "school", label: "School", hint: "Classes 6–12" },
  { id: "college", label: "College", hint: "Undergrad or postgrad" },
  { id: "exam", label: "Exam prep", hint: "JEE, NEET, UPSC, SAT, GATE…" },
  { id: "self", label: "Self-learning", hint: "Learning for myself" },
];

const STYLES = [
  { id: "visual", label: "Visual", hint: "Diagrams, pictures, mind-maps" },
  { id: "examples", label: "Examples", hint: "Show me solved problems" },
  { id: "practice", label: "Practice", hint: "Learn by doing questions" },
  { id: "discussion", label: "Talking it out", hint: "Explain it like a chat" },
  { id: "reading", label: "Reading", hint: "Notes and text" },
];

const SUBJECTS = ["Physics", "Chemistry", "Maths", "Biology", "English", "History", "Computer Science", "Economics"];
const GOALS = ["Top rank", "Pass comfortably", "Understand concepts deeply", "Build consistency", "Reduce stress"];
const HOBBIES = ["Cricket", "Music", "Gaming", "Anime", "Football", "Drawing", "Movies", "Coding"];

const EMPTY = {
  level: "", grade: "", subjects: [], exam_name: "", exam_date: "",
  goals: [], learning_style: "", hobbies: [],
};

export default function OnboardingPage() {
  const { profile, save } = useProfile();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const editing = params.get("edit") === "1";

  const [step, setStep] = useState(0);
  const [form, setForm] = useState(EMPTY);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (profile) {
      setForm({
        level: profile.level || "",
        grade: profile.grade || "",
        subjects: profile.subjects || [],
        exam_name: profile.exam_name || "",
        exam_date: profile.exam_date || "",
        goals: profile.goals || [],
        learning_style: profile.learning_style || "",
        hobbies: profile.hobbies || [],
      });
    }
  }, [profile]);

  const set = (key, value) => setForm((f) => ({ ...f, [key]: value }));
  const TOTAL = 4;

  const finish = async () => {
    setSaving(true);
    setError("");
    try {
      await save({
        ...form,
        grade: form.grade.trim() || null,
        exam_name: form.exam_name.trim() || null,
        exam_date: form.exam_date || null,
        onboarded: true,
      });
      navigate(editing ? "/memory" : "/chat", { replace: true });
    } catch (e) {
      setError(e.message);
      setSaving(false);
    }
  };

  const skip = async () => {
    setSaving(true);
    try {
      await save({ onboarded: true });
      navigate("/chat", { replace: true });
    } catch (e) {
      setError(e.message);
      setSaving(false);
    }
  };

  const canNext = step !== 0 || !!form.level;

  return (
    <div className="ob-page">
      <div className="ob-card">
        <div className="ob-top">
          <div className="ob-dot" />
          <div className="ob-progress">
            {Array.from({ length: TOTAL }).map((_, i) => (
              <span key={i} className={i <= step ? "on" : ""} />
            ))}
          </div>
          {!editing ? (
            <button className="ob-skip" onClick={skip} disabled={saving}>Skip for now</button>
          ) : (
            <button className="ob-skip" onClick={() => navigate("/memory")}>Cancel</button>
          )}
        </div>

        {step === 0 && (
          <section>
            <h1>Hey, I'm Nova 👋</h1>
            <p className="ob-sub">Tell me about you so I can actually be useful. What are you studying for?</p>
            <div className="ob-grid">
              {LEVELS.map((l) => (
                <button
                  key={l.id}
                  type="button"
                  className={`ob-option ${form.level === l.id ? "sel" : ""}`}
                  onClick={() => set("level", l.id)}
                >
                  <strong>{l.label}</strong>
                  <span>{l.hint}</span>
                </button>
              ))}
            </div>
            <label className="ob-label">Class / year (optional)</label>
            <input
              className="ob-input"
              placeholder="e.g. 12th grade, 2nd year B.Tech"
              value={form.grade}
              onChange={(e) => set("grade", e.target.value)}
            />
          </section>
        )}

        {step === 1 && (
          <section>
            <h1>Which subjects?</h1>
            <p className="ob-sub">Type and press Enter, or tap a suggestion.</p>
            <ChipInput
              values={form.subjects}
              onChange={(v) => set("subjects", v)}
              placeholder="Add a subject…"
              suggestions={SUBJECTS}
            />
          </section>
        )}

        {step === 2 && (
          <section>
            <h1>What are you aiming for?</h1>
            <p className="ob-sub">I'll keep your goals and deadlines in mind.</p>
            <label className="ob-label">Goals</label>
            <ChipInput
              values={form.goals}
              onChange={(v) => set("goals", v)}
              placeholder="Add a goal…"
              suggestions={GOALS}
              max={6}
            />
            <div className="ob-row">
              <div>
                <label className="ob-label">Upcoming exam (optional)</label>
                <input
                  className="ob-input"
                  placeholder="e.g. JEE Main, Physics midterm"
                  value={form.exam_name}
                  onChange={(e) => set("exam_name", e.target.value)}
                />
              </div>
              <div>
                <label className="ob-label">Exam date</label>
                <input
                  className="ob-input"
                  type="date"
                  value={form.exam_date}
                  onChange={(e) => set("exam_date", e.target.value)}
                />
              </div>
            </div>
          </section>
        )}

        {step === 3 && (
          <section>
            <h1>How do you learn best?</h1>
            <div className="ob-grid">
              {STYLES.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  className={`ob-option ${form.learning_style === s.id ? "sel" : ""}`}
                  onClick={() => set("learning_style", s.id)}
                >
                  <strong>{s.label}</strong>
                  <span>{s.hint}</span>
                </button>
              ))}
            </div>
            <label className="ob-label">What do you do for fun?</label>
            <ChipInput
              values={form.hobbies}
              onChange={(v) => set("hobbies", v)}
              placeholder="Add a hobby…"
              suggestions={HOBBIES}
            />
          </section>
        )}

        {error && <div className="ob-error">{error}</div>}

        <div className="ob-nav">
          <button
            className="ob-btn ghost"
            onClick={() => setStep((s) => s - 1)}
            disabled={step === 0 || saving}
          >
            <ArrowLeft size={16} /> Back
          </button>
          {step < TOTAL - 1 ? (
            <button className="ob-btn" onClick={() => setStep((s) => s + 1)} disabled={!canNext}>
              Next <ArrowRight size={16} />
            </button>
          ) : (
            <button className="ob-btn" onClick={finish} disabled={saving}>
              {saving ? "Saving…" : editing ? "Save" : "Let's go"} <Check size={16} />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}