import { ArrowLeft } from "lucide-react";
import { useNavigate } from "react-router-dom";
import "../styles/backbutton.css";

export default function BackButton({ to = "/chat", label = "Back" }) {
  const navigate = useNavigate();

  function goBack() {
    if (window.history.state && window.history.state.idx > 0) navigate(-1);
    else navigate(to);
  }

  return (
    <button type="button" className="back-btn" onClick={goBack} aria-label={label}>
      <ArrowLeft size={16} />
      <span>{label}</span>
    </button>
  );
}
