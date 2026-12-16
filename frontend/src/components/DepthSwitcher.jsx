import { Zap, BookOpen, GraduationCap } from "lucide-react";
import "../styles/depth-switch.css";

const DEPTHS = [
  { id: "simple", label: "Simple", hint: "Plain words, short answer", Icon: Zap },
  { id: "standard", label: "Standard", hint: "Balanced study explanation", Icon: BookOpen },
  { id: "exam", label: "Exam", hint: "Full exam-ready answer", Icon: GraduationCap },
];

export default function DepthSwitcher({ depth, onChange }) {
  return (
    <div className="depth-switch" role="tablist" aria-label="Answer depth">
      {DEPTHS.map(({ id, label, hint, Icon }) => (
        <button
          key={id}
          type="button"
          role="tab"
          aria-selected={depth === id}
          className={depth === id ? "active" : ""}
          onClick={() => onChange(id)}
          title={hint}
        >
          <Icon size={13} />
          <span>{label}</span>
        </button>
      ))}
    </div>
  );
}
