import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { CalendarDays, GraduationCap, Heart, Pencil, Sparkles, Target } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useMemories } from "../context/MemoryContext";
import { profileApi, statsApi } from "../api/novaApi";
import { categoryMeta } from "../utils/constellation";
import BackButton from "../components/BackButton";
import "../styles/profile.css";

function daysUntil(dateStr) {
  if (!dateStr) return null;
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return null;
  const today = new Date();
  const a = Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
  const b = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
  return Math.round((a - b) / 86400000);
}

function countdownLabel(dateStr) {
  const days = daysUntil(dateStr);
  if (days === null) return dateStr || "No date set";
  if (days === 0) return "Today. You've got this.";
  if (days > 1) return `${days} days to go`;
  if (days === 1) return "Tomorrow";
  return `${Math.abs(days)} days ago`;
}

function listValue(value) {
  return Array.isArray(value) ? value : value ? [value] : [];
}

export default function ProfilePage() {
  const { user } = useAuth();
  const { traits, ensureFresh } = useMemories();
  const navigate = useNavigate();
  const [profile, setProfile] = useState(null);
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");

  useEffect(() => {
    let alive = true;
    ensureFresh();
    Promise.all([profileApi.get(), statsApi.get()])
      .then(([p, s]) => {
        if (!alive) return;
        setProfile(p);
        setStats(s);
        setErr("");
      })
      .catch((e) => { if (alive) setErr(e.message); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [ensureFresh]);

  const bond = stats?.bond;
  const counts = stats?.counts || {};
  const subjects = listValue(profile?.subjects);
  const goals = listValue(profile?.goals);
  const hobbies = listValue(profile?.hobbies);
  const totalMemories = counts.memories || 0;
  const breakdown = (stats?.categories || []).map((row) => ({
    ...row,
    ...categoryMeta(row.category),
    pct: totalMemories ? Math.round((row.count / totalMemories) * 100) : 0,
  }));

  return (
    <div className="profile-page">
      <header className="pf-head">
        <BackButton />
        <div className="pf-avatar">{(user?.name || "?").charAt(0).toUpperCase()}</div>
        <div className="pf-id">
          <h1>{user?.name || "You"}</h1><p>{user?.email}</p>
          <div className="pf-sub">
            {profile?.level && <span className="pf-pill">{profile.level}</span>}
            {profile?.grade && <span className="pf-pill">{profile.grade}</span>}
            {profile?.learning_style && <span className="pf-pill">{profile.learning_style} learner</span>}
          </div>
        </div>
        <button className="pf-edit" onClick={() => navigate("/onboarding?edit=1")}><Pencil size={14} /> Edit profile</button>
      </header>

      {err && <p className="pf-err">{err}</p>}
      {loading && <p className="pf-loading">Reading your profile…</p>}

      <div className="pf-grid">
        <section className="pf-card pf-bond">
          <div className="pf-card-head"><Sparkles size={16} /><h2>Bond with {bond?.name || "Nova"}</h2></div>
          <div className="pf-level"><strong>Level {bond?.level ?? 1}</strong><span>{bond?.xp_into_level ?? 0} / {bond?.xp_for_next ?? 100} XP</span></div>
          <div className="bond-bar"><div className="bond-fill" style={{ width: `${Math.round((bond?.progress ?? 0) * 100)}%` }} /></div>
          <p className="pf-muted">{bond?.tone ? `Nova's tone: ${bond.tone}. ` : ""}Every real conversation nudges this bar.</p>
        </section>

        <section className="pf-card">
          <div className="pf-card-head"><CalendarDays size={16} /><h2>{profile?.exam_name || "Countdown"}</h2></div>
          <p className="pf-big">{countdownLabel(profile?.exam_date)}</p>
          {profile?.exam_date && <p className="pf-muted">Target date: {profile.exam_date}</p>}
          {!profile?.exam_name && !profile?.exam_date && <p className="pf-muted">Add an exam to keep the pressure gentle and visible.</p>}
        </section>

        <section className="pf-card">
          <div className="pf-card-head"><GraduationCap size={16} /><h2>Subjects</h2></div>
          {subjects.length === 0 ? <p className="pf-muted">No subjects yet.</p> :
            <div className="pf-chips">{subjects.map((s) => <span key={s} className="pf-chip">{s}</span>)}</div>}
        </section>

        <section className="pf-card">
          <div className="pf-card-head"><Heart size={16} /><h2>Core traits</h2></div>
          {traits.length === 0 ? <p className="pf-muted">Nova hasn&apos;t pinned any traits yet. They appear as you open up.</p> :
            <div className="pf-chips">{traits.map((t) => <span key={t.id} className="pf-chip trait">{t.text}</span>)}</div>}
        </section>

        <section className="pf-card pf-wide">
          <div className="pf-card-head"><Target size={16} /><h2>What you&apos;re working on</h2></div>
          <div className="pf-cols">
            <div><h3>Goals</h3><p className="pf-text">{goals.length ? goals.join(", ") : "Not set yet."}</p></div>
            <div><h3>Hobbies</h3><p className="pf-text">{hobbies.length ? hobbies.join(", ") : "Not set yet."}</p></div>
          </div>
        </section>

        <section className="pf-card pf-wide">
          <div className="pf-card-head"><Sparkles size={16} /><h2>What Nova remembers</h2></div>
          <div className="pf-tiles">
            <div className="pf-tile"><strong>{counts.memories ?? 0}</strong><span>memories</span></div>
            <div className="pf-tile"><strong>{counts.traits ?? 0}</strong><span>traits</span></div>
            <div className="pf-tile"><strong>{counts.chats ?? 0}</strong><span>chats</span></div>
            <div className="pf-tile"><strong>{counts.messages ?? 0}</strong><span>messages</span></div>
            <div className="pf-tile"><strong>{counts.voice ?? 0}</strong><span>voice notes</span></div>
            <div className="pf-tile"><strong>{stats?.fresh_memories ?? 0}</strong><span>new today</span></div>
          </div>
          {breakdown.length > 0 && (
            <div className="pf-breakdown">
              {breakdown.map((row) => (
                <div className="bd-row" key={row.category}>
                  <span className="bd-label"><i style={{ background: row.color }} />{row.label}</span>
                  <span className="bd-track"><span className="bd-fill" style={{ width: `${Math.max(4, row.pct)}%`, background: row.color }} /></span>
                  <span className="bd-num">{row.count}</span>
                </div>
              ))}
            </div>
          )}
          <button className="pf-link" onClick={() => navigate("/constellation")}>Open the Memory Constellation →</button>
        </section>
      </div>
    </div>
  );
}