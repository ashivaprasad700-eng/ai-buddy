import { useEffect, useState } from "react";
import { Check, Pencil, Trash2, X } from "lucide-react";
import { CATEGORIES, categoryMeta, fmtDate } from "../utils/constellation";

export default function StarPanel({ star, onClose, onSave, onDelete }) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState("");
  const [category, setCategory] = useState("event");
  const [importance, setImportance] = useState(5);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => {
    if (!star) return;
    setEditing(false);
    setErr("");
    setText(star.text || "");
    setCategory(star.category === "traits" ? "personality" : star.category);
    setImportance(star.importance || 5);
  }, [star]);

  if (!star) return null;
  const isMemory = star.kind === "memory";
  const meta = categoryMeta(isMemory ? star.category : "personality");

  async function save() {
    const clean = text.trim();
    if (!clean) return setErr("A memory can't be empty.");
    setBusy(true);
    setErr("");
    try {
      await onSave(star.memoryId, { text: clean, category, importance: Number(importance) });
      setEditing(false);
    } catch (e) { setErr(e.message); }
    finally { setBusy(false); }
  }

  async function del() {
    setBusy(true);
    setErr("");
    try { await onDelete(star.memoryId); }
    catch (e) { setErr(e.message); setBusy(false); }
  }

  return (
    <aside className="star-panel">
      <div className="sp-head">
        <span className="sp-chip" style={{ "--chip": meta.color }}>{isMemory ? meta.label : "Core trait"}</span>
        <button className="sp-x" onClick={onClose} aria-label="Close"><X size={16} /></button>
      </div>
      {editing ? (
        <>
          <textarea className="sp-text" rows={5} value={text} onChange={(e) => setText(e.target.value)} />
          <div className="sp-row">
            <label htmlFor={`cat-${star.id}`}>Category</label>
            <select id={`cat-${star.id}`} value={category} onChange={(e) => setCategory(e.target.value)}>
              {CATEGORIES.filter((c) => c.key !== "other").map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
            </select>
          </div>
          <div className="sp-row">
            <label htmlFor={`imp-${star.id}`}>Importance <strong>{importance}</strong></label>
            <input id={`imp-${star.id}`} type="range" min={1} max={10} value={importance}
              onChange={(e) => setImportance(e.target.value)} />
          </div>
          {err && <p className="sp-err">{err}</p>}
          <div className="sp-actions">
            <button className="sp-btn ghost" onClick={() => setEditing(false)} disabled={busy}>Cancel</button>
            <button className="sp-btn primary" onClick={save} disabled={busy}><Check size={14} /> {busy ? "Saving…" : "Save"}</button>
          </div>
        </>
      ) : (
        <>
          <p className="sp-body">{star.text}</p>
          <div className="sp-meta">
            {isMemory && <span>Importance {star.importance}/10</span>}
            {isMemory && <span>{fmtDate(star.createdAt) || "—"}</span>}
            {!isMemory && <span>Confidence {Math.round((star.confidence || 0.5) * 100)}%</span>}
          </div>
          {err && <p className="sp-err">{err}</p>}
          {isMemory ? (
            <div className="sp-actions">
              <button className="sp-btn danger" onClick={del} disabled={busy}><Trash2 size={14} /> Forget</button>
              <button className="sp-btn primary" onClick={() => setEditing(true)} disabled={busy}><Pencil size={14} /> Edit</button>
            </div>
          ) : <p className="sp-note">Core traits are inferred by Nova from your conversations and update on their own.</p>}
        </>
      )}
    </aside>
  );
}