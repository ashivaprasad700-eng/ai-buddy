import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Sparkles } from "lucide-react";
import { useMemories } from "../context/MemoryContext";

function toIds(raw) {
  if (!raw) return [];
  if (Array.isArray(raw)) return raw;
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export default function MemoryChips({ ids }) {
  const { byId, ensureFresh } = useMemories();
  const [open, setOpen] = useState(false);

  const list = toIds(ids);
  const items = list.map((id) => byId[id]).filter(Boolean);
  const missing = list.some((id) => !byId[id]);

  useEffect(() => {
    if (missing) ensureFresh();
  }, [missing, ensureFresh]);

  if (!items.length) return null;

  return (
    <div className="mem-chips">
      <button className="mem-chips-toggle" onClick={() => setOpen((o) => !o)}>
        <Sparkles size={12} />
        I remembered {items.length} thing{items.length > 1 ? "s" : ""}
      </button>
      {open && (
        <div className="mem-chips-list">
          {items.map((m) => (
            <span key={m.id} className="mem-chip" title={m.content}>
              {m.content}
            </span>
          ))}
          <Link to="/memory" className="mem-chips-all">
            See everything Nova knows →
          </Link>
        </div>
      )}
    </div>
  );
}