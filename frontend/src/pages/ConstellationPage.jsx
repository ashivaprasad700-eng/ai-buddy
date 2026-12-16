import { useEffect, useMemo, useState } from "react";
import { Search } from "lucide-react";
import { useMemories } from "../context/MemoryContext";
import BackButton from "../components/BackButton";
import StarMap from "../components/StarMap";
import StarPanel from "../components/StarPanel";
import { CATEGORIES, buildConstellation, normalizeCategory } from "../utils/constellation";
import "../styles/constellation.css";

export default function ConstellationPage() {
  const { memories, traits, loading, error, reload, update, remove } = useMemories();
  const [filter, setFilter] = useState("all");
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState(null);

  useEffect(() => { reload(); }, [reload]);

  const { stars, lines, clusters } = useMemo(
    () => buildConstellation(memories, traits),
    [memories, traits]
  );
  const selected = useMemo(
    () => stars.find((s) => s.id === selectedId) || null,
    [stars, selectedId]
  );
  const counts = useMemo(() => {
    const map = {};
    memories.forEach((m) => {
      const k = normalizeCategory(m.category);
      map[k] = (map[k] || 0) + 1;
    });
    return map;
  }, [memories]);
  const chips = useMemo(
    () => [
      { key: "all", label: "All", color: "#8b8cf6" },
      ...CATEGORIES.filter((c) => counts[c.key]).map((c) => ({
        ...c, label: `${c.label} ${counts[c.key]}`,
      })),
    ],
    [counts]
  );

  async function handleSave(id, fields) { await update(id, fields); }
  async function handleDelete(id) {
    await remove(id);
    setSelectedId(null);
  }

  const empty = !loading && memories.length === 0;

  return (
    <div className="constellation-page">
      <header className="cst-head">
        <div className="page-left">
          <BackButton />
          <div className="cst-title">
            <h1>Memory Constellation</h1>
            <p>{memories.length} {memories.length === 1 ? "star" : "stars"}
              {traits.length > 0 && ` · ${traits.length} core traits`}
              <span className="cst-hint"> · scroll to zoom, drag to pan, click a star</span>
            </p>
          </div>
        </div>
        <label className="cst-search">
          <Search size={15} />
          <input type="search" value={query} placeholder="Search memories…" onChange={(e) => setQuery(e.target.value)} />
        </label>
      </header>

      {chips.length > 1 && (
        <div className="cst-chips">
          {chips.map((c) => (
            <button key={c.key} type="button"
              className={`cst-chip ${filter === c.key ? "active" : ""}`}
              style={{ "--chip": c.color }} onClick={() => setFilter(c.key)}>
              <i />{c.label}
            </button>
          ))}
        </div>
      )}

      <div className="constellation-stage">
        {empty ? (
          <div className="cst-empty">
            <div className="cst-empty-orb" />
            <h2>Your sky is still dark</h2>
            <p>Nova hasn&apos;t recorded anything about you yet. Talk for a while — every detail you share becomes a star here.</p>
          </div>
        ) : (
          <StarMap stars={stars} lines={lines} clusters={clusters} filter={filter}
            query={query} selectedId={selectedId}
            onSelect={(id) => setSelectedId((prev) => (prev === id ? null : id))} />
        )}
        {selected && <StarPanel star={selected} onClose={() => setSelectedId(null)}
          onSave={handleSave} onDelete={handleDelete} />}
        {error && <p className="cst-error">{error}</p>}
      </div>
      <p className="cst-legend">Star size = importance. New memories glow for 24 hours. Hover to read, click to edit.</p>
    </div>
  );
}