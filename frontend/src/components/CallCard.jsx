import { useState } from "react";
import { ChevronDown, Phone } from "lucide-react";
import { estimateDuration, fmtTime } from "../utils/voice";

export default function CallCard({ run }) {
  const [open, setOpen] = useState(false);

  const total = run.reduce(
    (sum, m) => sum + (m.duration || (m.content ? estimateDuration(m.content) : 0)),
    0
  );
  const turns = run.filter((m) => m.role === "user").length;
  const live = run.some((m) => m.pending);

  return (
    <div className="call-card">
      <button type="button" className="call-card-head" onClick={() => setOpen((o) => !o)}>
        <span className="call-card-icon">
          <Phone size={15} />
        </span>
        <span className="call-card-title">
          <strong>Voice session</strong>
          <small>
            {live ? "In progress…" : `${fmtTime(total)} · ${turns} turn${turns === 1 ? "" : "s"}`}
          </small>
        </span>
        <ChevronDown size={16} className={open ? "flip" : ""} />
      </button>

      {open && (
        <div className="call-card-body">
          {run.map((m) => (
            <p key={m.id} className={m.role}>
              <b>{m.role === "user" ? "You" : "Nova"}</b>
              {m.content || "…"}
            </p>
          ))}
        </div>
      )}
    </div>
  );
}