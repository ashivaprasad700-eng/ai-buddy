import {
  MessageCircle,
  BookOpen,
  Target,
  GraduationCap,
} from "lucide-react";

const MODES = [
  { id: "friend", label: "Friend", Icon: MessageCircle },
  { id: "study", label: "Study", Icon: BookOpen },
  { id: "focus", label: "Focus", Icon: Target },
  { id: "teachback", label: "Teach-back", Icon: GraduationCap },
];

export default function ModeSwitcher({ mode, onChange }) {
  return (
    <div className="mode-switch" role="tablist" aria-label="Chat mode">
      {MODES.map(({ id, label, Icon }) => (
        <button
          key={id}
          type="button"
          role="tab"
          aria-selected={mode === id}
          className={mode === id ? "active" : ""}
          onClick={() => onChange(id)}
        >
          <Icon size={14} />
          <span>{label}</span>
        </button>
      ))}
    </div>
  );
}
