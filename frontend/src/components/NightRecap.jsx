import ReactMarkdown from "react-markdown";
import { Mail, Moon, Trash2 } from "lucide-react";

function formatDate(value) {
  if (!value) return "";

  // SQLite timestamps are stored as UTC without a timezone suffix.
  const normalized = /(?:Z|[+-]\d\d:\d\d)$/i.test(value)
    ? value
    : `${value}Z`;

  const date = new Date(normalized);

  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleString();
}

export default function NightRecap({ reflection, onDelete, deleting }) {
  const weekly = reflection.kind === "weekly";
  const Icon = weekly ? Mail : Moon;

  return (
    <article className="reflection-card">
      <div className="reflection-card-head">
        <div className="reflection-card-title">
          <span className="reflection-card-icon"><Icon size={18} /></span>
          <div>
            <h2>{weekly ? "Weekly letter" : "Night recap"}</h2>
            <span>{formatDate(reflection.created_at)}</span>
          </div>
        </div>

        <button
          type="button"
          className="reflection-delete"
          onClick={() => onDelete(reflection.id)}
          disabled={deleting}
          aria-label="Delete reflection"
          title="Delete reflection"
        >
          <Trash2 size={17} />
        </button>
      </div>

      <div className="reflection-content">
        <ReactMarkdown>{reflection.content}</ReactMarkdown>
      </div>
    </article>
  );
}