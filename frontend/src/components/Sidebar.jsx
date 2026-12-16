import { useState } from "react";
import {
  Plus,
  Trash2,
  LogOut,
  MessageCircle,
  BookOpen,
  Target,
  X,
  Brain,
  Orbit,
  UserRound,
  GraduationCap,
  LibraryBig,
  Moon,
  Pencil,
} from "lucide-react";
import { NavLink } from "react-router-dom";
import BuddyAvatar from "./BuddyAvatar";
import { getToken } from "../api/client";

const API = import.meta.env.VITE_API_URL || "http://127.0.0.1:8000";

const MODE_ICON = {
  friend: MessageCircle,
  study: BookOpen,
  focus: Target,
  teachback: GraduationCap,
};

export default function Sidebar({
  chats,
  activeId,
  user,
  open,
  onClose,
  onNew,
  onSelect,
  onDelete,
  onLogout,
}) {
  const [renamedTitles, setRenamedTitles] = useState({});
  const [renamingId, setRenamingId] = useState(null);

  async function renameChat(chat) {
    if (renamingId !== null) return;

    const currentTitle = renamedTitles[chat.id] ?? chat.title;
    const entered = window.prompt("Rename this chat:", currentTitle);

    if (entered === null) return;

    const title = entered.trim();

    if (!title) {
      window.alert("Please enter a chat name.");
      return;
    }

    if (Array.from(title).length > 200) {
      window.alert("A chat name can be at most 200 characters.");
      return;
    }

    // This title is used by the backend as its automatic-title sentinel.
    if (title === "New chat") {
      window.alert('Please choose a name other than "New chat".');
      return;
    }

    if (title === currentTitle) return;

    setRenamingId(chat.id);

    try {
      const token = getToken();

      const response = await fetch(`${API}/chats/${chat.id}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ title }),
      });

      if (!response.ok) {
        let message = `Could not rename the chat (${response.status}).`;

        try {
          const data = await response.json();
          if (typeof data.detail === "string") {
            message = data.detail;
          }
        } catch {
          // Keep the general error message.
        }

        throw new Error(message);
      }

      const updated = await response.json();

      setRenamedTitles((previous) => ({
        ...previous,
        [chat.id]: updated.title,
      }));
    } catch (error) {
      window.alert(error.message || "Could not rename the chat.");
    } finally {
      setRenamingId(null);
    }
  }

  return (
    <>
      {open && <div className="sidebar-backdrop" onClick={onClose} />}

      <aside className={`sidebar ${open ? "open" : ""}`}>
        <div className="sidebar-head">
          <div className="brand">
            <BuddyAvatar size={26} />
            <span>Nova</span>
          </div>

          <button
            className="icon-btn sidebar-close"
            onClick={onClose}
            aria-label="Close menu"
          >
            <X size={18} />
          </button>
        </div>

        <button className="new-chat" onClick={onNew}>
          <Plus size={16} /> New chat
        </button>

        <div className="sidebar-label">Recent</div>

        <nav className="chat-list">
          {chats.length === 0 && (
            <p className="sidebar-empty">No chats yet. Say hi!</p>
          )}

          {chats.map((chat) => {
            const Icon = MODE_ICON[chat.mode] || MessageCircle;
            const title = renamedTitles[chat.id] ?? chat.title;

            return (
              <div
                key={chat.id}
                className={`chat-item ${chat.id === activeId ? "active" : ""}`}
              >
                <button
                  type="button"
                  className="chat-item-main"
                  onClick={() => onSelect(chat.id)}
                  title={title}
                >
                  <Icon size={14} />
                  <span>{title}</span>
                </button>

                <button
                  type="button"
                  className="chat-item-del"
                  onClick={() => renameChat(chat)}
                  disabled={renamingId !== null}
                  aria-label={`Rename ${title}`}
                  title="Rename chat"
                >
                  <Pencil size={14} />
                </button>

                <button
                  type="button"
                  className="chat-item-del"
                  onClick={() => onDelete(chat.id)}
                  aria-label={`Delete ${title}`}
                  title="Delete chat"
                >
                  <Trash2 size={14} />
                </button>
              </div>
            );
          })}
        </nav>

        <NavLink to="/study" className="nova-memory-link" onClick={onClose}>
          <LibraryBig size={16} /> Study hub
        </NavLink>

        <NavLink to="/reflection" className="nova-memory-link" onClick={onClose}>
          <Moon size={16} /> Reflections
        </NavLink>

        <NavLink to="/memory" className="nova-memory-link" onClick={onClose}>
          <Brain size={16} /> Memory
        </NavLink>

        <NavLink
          to="/constellation"
          className="nova-memory-link"
          onClick={onClose}
        >
          <Orbit size={16} /> Constellation
        </NavLink>

        <NavLink to="/profile" className="nova-memory-link" onClick={onClose}>
          <UserRound size={16} /> Profile
        </NavLink>

        <div className="sidebar-foot">
          <div className="user-chip">
            <div className="user-avatar">
              {user.name.charAt(0).toUpperCase()}
            </div>

            <div className="user-meta">
              <strong>{user.name}</strong>
              <span>{user.email}</span>
            </div>
          </div>

          <button
            className="icon-btn"
            onClick={onLogout}
            title="Log out"
            aria-label="Log out"
          >
            <LogOut size={16} />
          </button>
        </div>
      </aside>
    </>
  );
}