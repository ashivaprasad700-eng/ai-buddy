import { memo, useMemo } from "react";
import { seededBars } from "../utils/voice";

function Waveform({ seed, progress = 0, active = false, count = 32 }) {
  const bars = useMemo(() => seededBars(seed, count), [seed, count]);
  return (
    <div className={`wave ${active ? "active" : ""}`} aria-hidden="true">
      {bars.map((h, i) => (
        <span
          key={i}
          className={i / count < progress ? "on" : ""}
          style={{ height: `${Math.round(h * 100)}%`, animationDelay: `${(i % 8) * 70}ms` }}
        />
      ))}
    </div>
  );
}

export default memo(Waveform);