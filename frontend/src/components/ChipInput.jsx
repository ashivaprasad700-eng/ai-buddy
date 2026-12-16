import { useState } from "react";
import { X } from "lucide-react";

export default function ChipInput({ values, onChange, placeholder, suggestions = [], max = 12 }) {
  const [text, setText] = useState("");

  const has = (v) => values.some((x) => x.toLowerCase() === v.toLowerCase());

  const add = (raw) => {
    const v = raw.trim();
    if (!v || has(v) || values.length >= max) {
      setText("");
      return;
    }
    onChange([...values, v]);
    setText("");
  };

  const remove = (v) => onChange(values.filter((x) => x !== v));

  const onKeyDown = (e) => {
    if (e.key === "Enter" || e.key === ",") {
      e.preventDefault();
      add(text);
    } else if (e.key === "Backspace" && !text && values.length) {
      onChange(values.slice(0, -1));
    }
  };

  const remaining = suggestions.filter((s) => !has(s));

  return (
    <div className="chipinput">
      <div className="chipinput-box">
        {values.map((v) => (
          <span key={v} className="chip chip-on">
            {v}
            <button type="button" onClick={() => remove(v)} aria-label={`Remove ${v}`}>
              <X size={12} />
            </button>
          </span>
        ))}
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={onKeyDown}
          onBlur={() => add(text)}
          placeholder={values.length ? "" : placeholder}
        />
      </div>
      {remaining.length > 0 && (
        <div className="chipinput-suggest">
          {remaining.slice(0, 10).map((s) => (
            <button type="button" key={s} className="chip" onClick={() => add(s)}>
              + {s}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}