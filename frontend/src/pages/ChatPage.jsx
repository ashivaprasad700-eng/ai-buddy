import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Menu } from "lucide-react";
import { api } from "../api/client";
import { useAuth } from "../context/AuthContext";
import { useChat } from "../hooks/useChat";
import Sidebar from "../components/Sidebar";
import ChatWindow from "../components/ChatWindow";
import ChatInput from "../components/ChatInput";
import ModeSwitcher from "../components/ModeSwitcher";
import DepthSwitcher from "../components/DepthSwitcher";
import BuddyAvatar from "../components/BuddyAvatar";
import CallOverlay from "../components/CallOverlay";
import TeachBackPanel from "../components/TeachBackPanel";
import DoubtPanel from "../components/DoubtPanel";
import { speak, cancelSpeech } from "../utils/tts";

const DEPTH_KEY = "nova_depth";

function readStoredDepth() {
  try {
    const value = localStorage.getItem(DEPTH_KEY);
    if (value === "simple" || value === "standard" || value === "exam") {
      return value;
    }
  } catch {
    /* localStorage unavailable */
  }
  return "standard";
}

export default function ChatPage() {
  const { chatId: param } = useParams();
  const parsed = Number(param);
  const chatId =
    param && Number.isInteger(parsed) && parsed > 0 ? parsed : null;

  const navigate = useNavigate();
  const { user, logout } = useAuth();

  const [chats, setChats] = useState([]);
  const [menuOpen, setMenuOpen] = useState(false);
  const [desktopSidebarOpen, setDesktopSidebarOpen] = useState(true);
  const [isNarrow, setIsNarrow] = useState(
    () => window.matchMedia("(max-width: 820px)").matches
  );
  const [callOpen, setCallOpen] = useState(false);
  const [dropActive, setDropActive] = useState(false);
  const [droppedFiles, setDroppedFiles] = useState(null);
  const [doubtTarget, setDoubtTarget] = useState(null);
  const [doubtCounts, setDoubtCounts] = useState({});
  const [depth, setDepth] = useState(readStoredDepth);

  const dragDepthRef = useRef(0);
  const chatIdRef = useRef(chatId);

  useEffect(() => {
    try {
      localStorage.setItem(DEPTH_KEY, depth);
    } catch {
      /* ignore */
    }
  }, [depth]);

  // Keep the mobile drawer and desktop sidebar behavior separate.
  useEffect(() => {
    const query = window.matchMedia("(max-width: 820px)");

    function handleChange(event) {
      setIsNarrow(event.matches);
      setMenuOpen(false);
    }

    setIsNarrow(query.matches);
    query.addEventListener("change", handleChange);

    return () => {
      query.removeEventListener("change", handleChange);
    };
  }, []);

  const refreshChats = useCallback(
    () => api.listChats().then(setChats).catch(() => {}),
    []
  );

  useEffect(() => {
    refreshChats();
  }, [refreshChats]);

  const {
    messages,
    mode,
    setMode,
    loading,
    streaming,
    streamingHere,
    error,
    send,
    retry,
    edit,
    retryingUserId,
  } = useChat(chatId, {
    depth,
    onCreated: (chat) => {
      setChats((prev) => [chat, ...prev]);
      navigate(`/chat/${chat.id}`);
    },
    onTouched: refreshChats,
  });

  // Doubt threads belong to one chat: close the panel and reload counts
  // when the chat changes.
  useEffect(() => {
    chatIdRef.current = chatId;
    setDoubtTarget(null);
    setDoubtCounts({});

    if (!chatId) return;

    let cancelled = false;

    api
      .listDoubts(chatId)
      .then((rows) => {
        if (cancelled) return;
        const map = {};
        for (const row of rows) {
          map[row.message_id] = row.count;
        }
        setDoubtCounts(map);
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [chatId]);

  const handleAskDoubt = useCallback((message) => {
    setDoubtTarget({
      messageId: message.id,
      preview: message.content,
    });
  }, []);

  const closeDoubt = useCallback(() => {
    setDoubtTarget(null);
  }, []);

  const handleDoubtCount = useCallback((forChatId, messageId, count) => {
    if (forChatId !== chatIdRef.current) return;

    setDoubtCounts((prev) => {
      const next = { ...prev };
      if (count > 0) {
        next[messageId] = count;
      } else {
        delete next[messageId];
      }
      return next;
    });
  }, []);

  const syncedRef = useRef(null);

  useEffect(() => {
    if (syncedRef.current === chatId) return;

    const chat = chats.find((c) => c.id === chatId);

    if (chat) {
      setMode(chat.mode);
      syncedRef.current = chatId;
    } else if (chatId === null) {
      syncedRef.current = null;
    }
  }, [chatId, chats, setMode]);

  const lastSpokenRef = useRef(null);

  useEffect(() => {
    if (streaming) return;

    const last = messages[messages.length - 1];

    if (
      last &&
      last.role === "assistant" &&
      last.type === "voice" &&
      last.content &&
      last.id !== lastSpokenRef.current
    ) {
      lastSpokenRef.current = last.id;
      speak(last.content);
    }
  }, [messages, streaming]);

  const handleTextSend = useCallback(
    (text, files) => {
      cancelSpeech();
      return send(text, undefined, { files: files || [] });
    },
    [send]
  );

  const handleVoiceSend = useCallback(
    (text, secs) => {
      cancelSpeech();
      send(text, undefined, { voice: "voice", duration: secs });
    },
    [send]
  );

  const handleCall = useCallback(() => {
    cancelSpeech();
    setCallOpen(true);
  }, []);

  function toggleSidebar() {
    if (isNarrow) {
      setMenuOpen((open) => !open);
    } else {
      setDesktopSidebarOpen((open) => !open);
    }
  }

  async function handleDelete(id) {
    if (!window.confirm("Delete this chat? This can't be undone.")) return;

    try {
      await api.deleteChat(id);
      setChats((prev) => prev.filter((c) => c.id !== id));

      if (id === chatId) {
        navigate("/chat");
      }
    } catch {
      /* ignore */
    }
  }

  function containsFiles(event) {
    return Array.from(event.dataTransfer?.types || []).includes("Files");
  }

  function handleDragEnter(event) {
    if (!containsFiles(event)) return;
    event.preventDefault();
    dragDepthRef.current += 1;
    setDropActive(true);
  }

  function handleDragOver(event) {
    if (!containsFiles(event)) return;
    event.preventDefault();
    event.stopPropagation();

    if (event.dataTransfer) {
      event.dataTransfer.dropEffect = "copy";
    }
  }

  function handleDragLeave(event) {
    event.preventDefault();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);

    if (dragDepthRef.current === 0) {
      setDropActive(false);
    }
  }

  function handleDrop(event) {
    event.preventDefault();
    event.stopPropagation();
    dragDepthRef.current = 0;
    setDropActive(false);

    if (!streaming) {
      const files = Array.from(event.dataTransfer?.files || []);
      if (files.length > 0) {
        setDroppedFiles({ files, id: Date.now() });
      }
    }
  }

  const last = messages[messages.length - 1];

  let orbState = "idle";

  if (streamingHere) {
    orbState =
      last && last.role === "assistant" && last.content
        ? "speaking"
        : "thinking";
  }

  const status = {
    idle: "Here for you",
    thinking: "thinking…",
    speaking: "typing…",
  }[orbState];

  const sidebarExpanded = isNarrow ? menuOpen : desktopSidebarOpen;
  const showSidebar = isNarrow || desktopSidebarOpen;
  const showDepth = mode !== "friend";

  return (
    <div
      className="app-shell"
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      {showSidebar && (
        <Sidebar
          chats={chats}
          activeId={chatId}
          user={user}
          open={menuOpen}
          onClose={() => setMenuOpen(false)}
          onNew={() => {
            navigate("/chat");
            setMenuOpen(false);
          }}
          onSelect={(id) => {
            navigate(`/chat/${id}`);
            setMenuOpen(false);
          }}
          onDelete={handleDelete}
          onLogout={logout}
        />
      )}

      <main className={`main${dropActive ? " chat-drop-active" : ""}`}>
        <header className="topbar">
          <button
            type="button"
            className="icon-btn menu-btn"
            style={{ display: "grid" }}
            onClick={toggleSidebar}
            aria-label={sidebarExpanded ? "Hide sidebar" : "Show sidebar"}
            aria-expanded={sidebarExpanded}
            title={sidebarExpanded ? "Hide sidebar" : "Show sidebar"}
          >
            <Menu size={20} />
          </button>

          <div className="topbar-title">
            <BuddyAvatar size={30} state={orbState} />
            <div className="topbar-name">
              Nova
              <span className="topbar-sub">{status}</span>
            </div>
          </div>

          <ModeSwitcher mode={mode} onChange={setMode} />
        </header>

        {mode === "teachback" && <TeachBackPanel />}

        <ChatWindow
          messages={messages}
          loading={loading}
          chatId={chatId}
          userName={user.name}
          onSuggest={(text, suggestedMode) => send(text, suggestedMode)}
          onAskDoubt={handleAskDoubt}
          doubtCounts={doubtCounts}
          activeDoubtId={doubtTarget ? doubtTarget.messageId : null}
          onRetry={retry}
          retryingUserId={retryingUserId}
          onEdit={edit}
          busy={streaming}
        />

        {showDepth && (
          <div className="depth-bar">
            <DepthSwitcher depth={depth} onChange={setDepth} />
          </div>
        )}

        <ChatInput
          onSend={handleTextSend}
          disabled={streaming}
          error={error}
          onVoice={handleVoiceSend}
          onCall={handleCall}
          droppedFiles={droppedFiles}
        />

        {callOpen && (
          <CallOverlay send={send} onClose={() => setCallOpen(false)} />
        )}
      </main>

      {doubtTarget && chatId && (
        <DoubtPanel
          key={`${chatId}-${doubtTarget.messageId}`}
          chatId={chatId}
          messageId={doubtTarget.messageId}
          preview={doubtTarget.preview}
          onClose={closeDoubt}
          onCountChange={handleDoubtCount}
        />
      )}
    </div>
  );
}
