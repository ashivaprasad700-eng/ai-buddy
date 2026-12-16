import { useCallback, useEffect, useState } from "react";
import {
  BookOpen,
  Brain,
  ClipboardList,
  Heart,
  Timer,
  Sparkles,
} from "lucide-react";
import BackButton from "../components/BackButton";
import Flashcard from "../components/Flashcard";
import QuizCard from "../components/QuizCard";
import PomodoroTimer from "../components/PomodoroTimer";
import MistakeJournal from "../components/MistakeJournal";
import MoodCheckin from "../components/MoodCheckin";
import { studyApi } from "../api/novaApi";
import "../styles/study.css";

const TABS = [
  { id: "cards", label: "Flashcards", Icon: BookOpen },
  { id: "quiz", label: "Quiz", Icon: ClipboardList },
  { id: "timer", label: "Focus timer", Icon: Timer },
  { id: "mistakes", label: "Mistakes", Icon: Brain },
  { id: "mood", label: "Mood", Icon: Heart },
];

export default function StudyPage() {
  const [tab, setTab] = useState("cards");
  const [summary, setSummary] = useState(null);
  const [summaryError, setSummaryError] = useState("");

  const loadSummary = useCallback(async () => {
    try {
      const data = await studyApi.summary();
      setSummary(data);
      setSummaryError("");
    } catch (err) {
      setSummaryError(err.message);
    }
  }, []);

  useEffect(() => {
    loadSummary();
  }, [loadSummary]);

  return (
    <main className="study-page">
      <div className="study-wrap">
        <header className="study-header">
          <div className="study-header-left">
            <BackButton />
            <div>
              <span className="study-eyebrow"><Sparkles size={14} /> YOUR LEARNING SPACE</span>
              <h1>Study hub</h1>
              <p>Small steps. Real progress. Nova’s here with you.</p>
            </div>
          </div>
        </header>

        <div className="study-overview">
          <div>
            <span>Today’s focus</span>
            <strong>{summary?.today_minutes ?? "—"} <small>min</small></strong>
          </div>
          <div>
            <span>Study streak</span>
            <strong>{summary?.streak ?? "—"} <small>days</small></strong>
          </div>
          <div>
            <span>Recent topics</span>
            <strong>{summary?.topics?.length ?? "—"}</strong>
          </div>
        </div>

        {summaryError && <p className="study-error">Could not load summary: {summaryError}</p>}

        <nav className="study-tabs" aria-label="Study tools">
          {TABS.map(({ id, label, Icon }) => (
            <button
              key={id}
              className={tab === id ? "active" : ""}
              onClick={() => setTab(id)}
              type="button"
              aria-current={tab === id ? "page" : undefined}
            >
              <Icon size={16} />
              {label}
            </button>
          ))}
        </nav>

        {tab === "cards" && <Flashcard onActivity={loadSummary} />}
        {tab === "quiz" && <QuizCard onActivity={loadSummary} />}
        {tab === "timer" && <PomodoroTimer onSaved={loadSummary} />}
        {tab === "mistakes" && <MistakeJournal />}
        {tab === "mood" && <MoodCheckin />}

        {summary?.topics?.length > 0 && (
          <section className="study-topics">
            <h2>Recent topics</h2>
            <div className="topic-grid">
              {summary.topics.map((topic) => (
                <div className="topic-card" key={topic.topic}>
                  <div>
                    <strong>{topic.topic}</strong>
                    <span>{Math.round((topic.mastery || 0) * 100)}% practice estimate</span>
                  </div>
                  <div className="topic-progress">
                    <span style={{ width: `${Math.round((topic.mastery || 0) * 100)}%` }} />
                  </div>
                </div>
              ))}
            </div>
            <p className="study-note">
              The estimate is based on your flashcard and quiz results—not a formal assessment.
            </p>
          </section>
        )}
      </div>
    </main>
  );
}
