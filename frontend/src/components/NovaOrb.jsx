export default function NovaOrb({ state = "idle", size = 180, onClick }) {
  return (
    <button
      type="button"
      className={`vorb ${state}`}
      style={{ "--s": `${size}px` }}
      onClick={onClick}
      aria-label="Nova orb"
    >
      <span className="ring r1" />
      <span className="ring r2" />
      <span className="ring r3" />
      <span className="core" />
    </button>
  );
}