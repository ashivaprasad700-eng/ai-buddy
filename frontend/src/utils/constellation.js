// Layout maths for the Memory Constellation.
// Star positions are derived from the memory id, so a memory never moves.
export const WORLD = { w: 1000, h: 700 };
export const CENTER = { x: WORLD.w / 2, y: WORLD.h / 2 };

const RING = 240;
const TRAIT_RING = 88;

export const CATEGORIES = [
  { key: "personality", label: "Personality", color: "#a78bfa" },
  { key: "subject", label: "Subjects", color: "#38bdf8" },
  { key: "goal", label: "Goals", color: "#fbbf24" },
  { key: "event", label: "Moments", color: "#f472b6" },
  { key: "preference", label: "Likes", color: "#34d399" },
  { key: "emotion", label: "Feelings", color: "#fb7185" },
  { key: "relationship", label: "People", color: "#a3e635" },
  { key: "other", label: "Other", color: "#94a3b8" },
];

const KEY_INDEX = Object.fromEntries(CATEGORIES.map((c, i) => [c.key, i]));

export function categoryMeta(key) {
  return CATEGORIES[KEY_INDEX[key] ?? KEY_INDEX.other];
}

export function normalizeCategory(key) {
  return KEY_INDEX[key] === undefined ? "other" : key;
}

function noise(seed) {
  const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

export function clusterCenter(category) {
  if (category === "traits") return { ...CENTER };
  const idx = KEY_INDEX[normalizeCategory(category)] ?? KEY_INDEX.other;
  const step = (Math.PI * 2) / CATEGORIES.length;
  const angle = idx * step - Math.PI / 2;
  return {
    x: CENTER.x + Math.cos(angle) * RING,
    y: CENTER.y + Math.sin(angle) * RING * 0.8,
  };
}

export function parseDate(iso) {
  if (!iso) return null;
  const hasZone = /[zZ]$|[+-]\d\d:?\d\d$/.test(iso);
  const d = new Date(hasZone ? iso : `${iso}Z`);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function isFresh(iso, hours = 24) {
  const d = parseDate(iso);
  if (!d) return false;
  return Date.now() - d.getTime() < hours * 3600 * 1000;
}

export function fmtDate(iso) {
  const d = parseDate(iso);
  if (!d) return "";
  return d.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

export function buildConstellation(memories = [], traits = []) {
  const stars = [];
  const lines = [];
  const clusters = [];
  const groups = new Map();

  memories.forEach((m) => {
    const key = normalizeCategory(m.category);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(m);
  });

  groups.forEach((list, key) => {
    const meta = categoryMeta(key);
    const c = clusterCenter(key);
    const placed = [];

    list.forEach((m) => {
      const seed = Number(m.id) || 1;
      const a = noise(seed) * Math.PI * 2;
      const dist = 26 + Math.sqrt(noise(seed + 17)) * 118;
      const importance = Math.min(10, Math.max(1, Number(m.importance) || 5));
      const star = {
        id: `m-${m.id}`,
        memoryId: m.id,
        kind: "memory",
        text: m.text || "",
        category: key,
        color: meta.color,
        importance,
        createdAt: m.created_at,
        x: c.x + Math.cos(a) * dist * 1.2,
        y: c.y + Math.sin(a) * dist * 0.9,
        r: 2.6 + importance * 0.62,
      };
      placed.push(star);
      stars.push(star);
    });

    const ordered = [...placed].sort(
      (p, q) => Math.atan2(p.y - c.y, p.x - c.x) - Math.atan2(q.y - c.y, q.x - c.x)
    );
    for (let i = 0; i < ordered.length - 1; i += 1) {
      const p = ordered[i];
      const q = ordered[i + 1];
      if (Math.hypot(p.x - q.x, p.y - q.y) > 260) continue;
      lines.push({
        id: `${p.id}~${q.id}`,
        x1: p.x, y1: p.y, x2: q.x, y2: q.y,
        color: meta.color,
        cluster: key,
      });
    }

    clusters.push({
      key, label: meta.label, color: meta.color,
      x: c.x, y: c.y, count: placed.length,
    });
  });

  if (traits.length) {
    traits.forEach((t, i) => {
      const n = Math.max(1, traits.length);
      const a = (i / n) * Math.PI * 2 - Math.PI / 2;
      const dist = n === 1 ? 0 : TRAIT_RING;
      stars.push({
        id: `t-${t.id}`,
        traitId: t.id,
        kind: "trait",
        text: t.text || "",
        category: "traits",
        color: "#e9d5ff",
        importance: 10,
        confidence: t.confidence ?? 0.5,
        x: CENTER.x + Math.cos(a) * dist,
        y: CENTER.y + Math.sin(a) * dist,
        r: 7 + (t.confidence ?? 0.5) * 4,
      });
    });
    clusters.push({
      key: "traits", label: "Core", color: "#e9d5ff",
      x: CENTER.x, y: CENTER.y, count: traits.length, core: true,
    });
  }

  return { stars, lines, clusters };
}