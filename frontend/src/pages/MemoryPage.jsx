import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, Check, Pencil, Search, Sparkles, Trash2, X } from "lucide-react";
import { useMemories } from "../context/MemoryContext";
import { useProfile } from "../context/ProfileContext";

const catOf = (m) => String(m.category ?? m.type ?? "other");
const textOf = (m) => m.content ?? m.text ?? "";
const traitName = (t) => t.name ?? t.trait ?? t.label ?? "";
const traitPct = (t) => {
  const v = Number(t.score ?? t.strength ?? t.confidence ?? t.value);
  if (Number.isNaN(v)) return null;
  const frac = v <= 1 ? v : v / 100;
  return Math.round(Math.max(0, Math.min(1, frac)) * 100);
};
const fmtDate = (d) => {
  if (!d) return "";
  const dt = new Date(d);
  return Number.isNaN(dt.getTime()) ? "" : dt.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
};
const daysLeft = (iso) => {
  if (!iso) return null;
  const diff = Math.ceil((new Date(iso + "T00:00:00") - new Date()) / 86400000);
  return diff;
};

export default function MemoryPage() {
  const { memories, traits, loading, error, update, remove } = useMemories();
  const { profile } = useProfile();

  const [filter, setFilter] = useState("all");
  const [query, setQuery] = useState("");
  const [editingId, setEditingId] = useState(null);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState("");

  const categories = useMemo(() => {
    const set = new Set(memories.map(catOf));
    return ["all", ...Array.from(set)];
  }, [memories]);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return memories
      .filter((m) => filter === "all" || catOf(m) === filter)
      .filter((m) => !q || textOf(m).toLowerCase().includes(q))
      .sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0));
  }, [memories, filter, query]);

  const startEdit = (m) => {
    setEditingId(m.id);
    setDraft(textOf(m));
    setActionError("");
  };

  const saveEdit = async () => {
    if (!draft.trim()) return;
    setBusy(true);
    try {
      await update(editingId, draft.trim());
      setEditingId(null);
    } catch (e) {
      setActionError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const del = async (m) => {
    if (!window.confirm("Make Nova forget this?")) return;
    try {
      await remove(m.id);
    } catch (e) {
      setActionError(e.message);
    }
  };

  const left = daysLeft(profile?.exam_date);

  return (
    <div className="mem-page">
      <div className="mem-wrap">
        <Link to="/chat" className="mem-back">
          <ArrowLeft size={16} /> Back to chat
        </Link>

        <header className="mem-header">
          <h1>What Nova knows about you</h1>
          <p>Everything here is used to make Nova feel like it actually knows you. Edit or delete anything — you're in control.</p>
        </header>

        {/* Profile card */}
        <section className="mem-card">
          <div className="mem-card-head">
            <h2>Your profile</h2>
            <Link to="/onboarding?edit=1" className="mem-link">Edit</Link>
          </div>
          {profile && (profile.level || profile.subjects?.length || profile.exam_name) ? (
            <div className="mem-profile">
              {profile.level && <div><span>Studying</span>{profile.level}{profile.grade ? ` · ${profile.grade}` : ""}</div>}
              {profile.exam_name && (
                <div>
                  <span>Exam</span>
                  {profile.exam_name}
                  {profile.exam_date ? ` · ${fmtDate(profile.exam_date)}` : ""}
                  {left !== null && left >= 0 && <em className="mem-countdown">{left} day{left === 1 ? "" : "s"} left</em>}
                </div>
              )}
              {profile.learning_style && <div><span>Learns by</span>{profile.learning_style}</div>}
              {profile.subjects?.length > 0 && (
                <div><span>Subjects</span>{profile.subjects.map((s) => <b key={s} className="chip">{s}</b>)}</div>
              )}
              {profile.goals?.length > 0 && (
                <div><span>Goals</span>{profile.goals.map((s) => <b key={s} className="chip">{s}</b>)}</div>
              )}
              {profile.hobbies?.length > 0 && (
                <div><span>Fun</span>{profile.hobbies.map((s) => <b key={s} className="chip">{s}</b>)}</div>
              )}
            </div>
          ) : (
            <p className="mem-muted">Nothing here yet. <Link to="/onboarding?edit=1" className="mem-link">Tell Nova about yourself</Link></p>
          )}
        </section>

        {/* Traits */}
        <section className="mem-card">
          <div className="mem-card-head">
            <h2>Character traits</h2>
          </div>
          {traits.length === 0 ? (
            <p className="mem-muted">Nova learns your traits as you chat. Keep talking!</p>
          ) : (
            <div className="mem-traits">
              {traits.map((t, i) => {
                const pct = traitPct(t);
                return (
                  <div key={t.id ?? i} className="mem-trait">
                    <div className="mem-trait-name">{traitName(t)}</div>
                    {pct !== null && (
                      <div className="mem-bar"><div style={{ width: `${pct}%` }} /></div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Memories */}
        <section className="mem-card">
          <div className="mem-card-head">
            <h2>Memories <span className="mem-count">{memories.length}</span></h2>
          </div>

          <div className="mem-tools">
            <div className="mem-search">
              <Search size={14} />
              <input placeholder="Search memories…" value={query} onChange={(e) => setQuery(e.target.value)} />
            </div>
            <div className="mem-filters">
              {categories.map((c) => (
                <button key={c} className={`chip ${filter === c ? "chip-on" : ""}`} onClick={() => setFilter(c)}>
                  {c}
                </button>
              ))}
            </div>
          </div>

          {(error || actionError) && <div className="ob-error">{actionError || error}</div>}
          {loading && memories.length === 0 && <p className="mem-muted">Loading…</p>}

          {!loading && shown.length === 0 && (
            <div className="mem-empty">
              <Sparkles size={22} />
              <p>{memories.length === 0 ? "No memories yet. Chat with Nova and it will start remembering." : "No memories match."}</p>
            </div>
          )}

          <ul className="mem-list">
            {shown.map((m) => (
              <li key={m.id} className="mem-item">
                <div className="mem-item-main">
                  {editingId === m.id ? (
                    <textarea
                      autoFocus
                      value={draft}
                      onChange={(e) => setDraft(e.target.value)}
                      rows={2}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); saveEdit(); }
                        if (e.key === "Escape") setEditingId(null);
                      }}
                    />
                  ) : (
                    <p>{textOf(m)}</p>
                  )}
                  <div className="mem-meta">
                    <span className="mem-cat">{catOf(m)}</span>
                    {m.created_at && <span>{fmtDate(m.created_at)}</span>}
                  </div>
                </div>
                <div className="mem-actions">
                  {editingId === m.id ? (
                    <>
                      <button onClick={saveEdit} disabled={busy} title="Save"><Check size={15} /></button>
                      <button onClick={() => setEditingId(null)} title="Cancel"><X size={15} /></button>
                    </>
                  ) : (
                    <>
                      <button onClick={() => startEdit(m)} title="Edit"><Pencil size={15} /></button>
                      <button onClick={() => del(m)} title="Delete" className="danger"><Trash2 size={15} /></button>
                    </>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}