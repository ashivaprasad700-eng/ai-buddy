export default function BuddyAvatar({ size = 40, state = "idle" }) {
  return <div className="orb" data-state={state} style={{ "--size": `${size}px` }} />;
}