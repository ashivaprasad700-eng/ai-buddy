import { useCallback, useEffect, useRef, useState } from "react";
import { Maximize2 } from "lucide-react";
import { WORLD, isFresh } from "../utils/constellation";

const MIN_K = 0.6;
const MAX_K = 3;
const DRAG_THRESHOLD = 4;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

function truncate(text, max) {
  const t = (text || "").trim();
  return t.length > max ? `${t.slice(0, max - 1)}…` : t;
}

export default function StarMap({
  stars = [], lines = [], clusters = [], filter = "all", query = "",
  selectedId = null, onSelect,
}) {
  const svgRef = useRef(null);
  const drag = useRef(null);
  const moved = useRef(false);
  const [view, setView] = useState({ x: 0, y: 0, k: 1 });
  const [hover, setHover] = useState(null);

  const toWorld = useCallback((e) => {
    const svg = svgRef.current;
    if (!svg?.getScreenCTM) return { x: 0, y: 0 };
    const pt = svg.createSVGPoint();
    pt.x = e.clientX;
    pt.y = e.clientY;
    return pt.matrixTransform(svg.getScreenCTM().inverse());
  }, []);

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return undefined;
    const onWheel = (e) => {
      e.preventDefault();
      const p = toWorld(e);
      const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
      setView((v) => {
        const k = clamp(v.k * factor, MIN_K, MAX_K);
        if (k === v.k) return v;
        const cx = (p.x - v.x) / v.k;
        const cy = (p.y - v.y) / v.k;
        return { k, x: p.x - cx * k, y: p.y - cy * k };
      });
    };
    svg.addEventListener("wheel", onWheel, { passive: false });
    return () => svg.removeEventListener("wheel", onWheel);
  }, [toWorld]);

  function onPointerDown(e) {
    if (e.button !== undefined && e.button !== 0) return;
    const p = toWorld(e);
    moved.current = false;
    drag.current = {
      px: p.x,
      py: p.y,
      vx: view.x,
      vy: view.y,
      id: e.pointerId,
      captured: false,
    };
  }

  function onPointerMove(e) {
    const d = drag.current;
    if (!d) return;
    const p = toWorld(e);
    const dx = p.x - d.px;
    const dy = p.y - d.py;
    if (!moved.current && Math.hypot(dx, dy) > DRAG_THRESHOLD) {
      moved.current = true;
      setHover(null);
    }
    if (!moved.current) return;

    if (!d.captured) {
      d.captured = true;
      svgRef.current?.setPointerCapture?.(d.id);
      svgRef.current?.classList.add("dragging");
    }
    setView((v) => ({ ...v, x: d.vx + dx, y: d.vy + dy }));
  }

  function endDrag() {
    const d = drag.current;
    drag.current = null;
    const svg = svgRef.current;
    if (d?.captured && svg?.hasPointerCapture?.(d.id)) {
      svg.releasePointerCapture(d.id);
    }
    svg?.classList.remove("dragging");
  }

  function pick(star) {
    if (!moved.current) onSelect?.(star.id);
  }

  const q = query.trim().toLowerCase();
  const matches = (star) =>
    (filter === "all" || star.category === filter) &&
    (!q || (star.text || "").toLowerCase().includes(q));

  return (
    <div className="starmap-wrap">
      <svg ref={svgRef} className="starmap" viewBox={`0 0 ${WORLD.w} ${WORLD.h}`}
        preserveAspectRatio="xMidYMid meet" onPointerDown={onPointerDown}
        onPointerMove={onPointerMove} onPointerUp={endDrag}
        onPointerCancel={endDrag} role="presentation">
        <g transform={`translate(${view.x} ${view.y}) scale(${view.k})`}>
          {lines.map((l) => (
            <line key={l.id} x1={l.x1} y1={l.y1} x2={l.x2} y2={l.y2}
              stroke={l.color} strokeWidth={1}
              strokeOpacity={filter !== "all" && l.cluster !== filter ? 0.05 : 0.22}
              className="cst-line" />
          ))}
          {clusters.map((c) => (
            <text key={c.key} className="cluster-label" x={c.x} y={c.y + 4}
              textAnchor="middle" fill={c.color}
              fillOpacity={!c.core && filter !== "all" && c.key !== filter ? 0.18 : 0.75}>
              {c.label} · {c.count}
            </text>
          ))}
          {stars.map((s) => {
            const dim = !matches(s);
            const fresh = s.kind === "memory" && isFresh(s.createdAt);
            const active = selectedId === s.id;
            const delay = `${((s.x + s.y) % 600) / 100}s`;
            return (
              <g key={s.id} className={`star ${dim ? "dim" : ""} ${active ? "active" : ""}`}
                onMouseEnter={() => setHover(s)}
                onMouseLeave={() => setHover((h) => h?.id === s.id ? null : h)}
                onClick={() => pick(s)}>
                {fresh && <circle className="star-halo" cx={s.x} cy={s.y} r={s.r + 7}
                  fill="none" stroke={s.color} strokeWidth={1} />}
                {active && <circle cx={s.x} cy={s.y} r={s.r + 5} fill="none"
                  stroke="#fff" strokeOpacity={0.85} strokeWidth={1.4} />}
                <circle className="star-core" cx={s.x} cy={s.y} r={s.r} fill={s.color}
                  style={{ animationDelay: delay, color: s.color }} />
                {s.kind === "trait" && <text className="trait-label" x={s.x}
                  y={s.y + s.r + 13} textAnchor="middle">{truncate(s.text, 22)}</text>}
              </g>
            );
          })}
          {hover && (
            <g className="star-tip">
              <rect x={hover.x + 10} y={hover.y - 26}
                width={Math.min(300, 18 + truncate(hover.text, 40).length * 6.6)}
                height={22} rx={7} />
              <text x={hover.x + 19} y={hover.y - 11}>{truncate(hover.text, 40)}</text>
            </g>
          )}
        </g>
      </svg>
      <button type="button" className="starmap-reset"
        onClick={() => setView({ x: 0, y: 0, k: 1 })} title="Reset view">
        <Maximize2 size={14} /> Reset
      </button>
    </div>
  );
}