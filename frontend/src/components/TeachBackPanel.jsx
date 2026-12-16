import { GraduationCap } from "lucide-react";
import "../styles/study.css";

export default function TeachBackPanel() {
  return (
    <div className="teachback-banner">
      <GraduationCap size={18} />
      <div>
        <strong>Teach Nova something</strong>
        <span>
          Explain a topic in your own words. Nova will ask questions and help
          you spot gaps. Say “wrap up” when you’re ready for feedback.
        </span>
      </div>
    </div>
  );
}
