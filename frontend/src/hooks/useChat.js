import { useEffect, useMemo, useRef, useState } from "react";
import {
  api,
  streamMessage,
  streamRetryMessage,
  streamEditMessage,
} from "../api/client";
import { voiceApi } from "../api/novaApi";
import { estimateDuration, groupCalls } from "../utils/voice";

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// Exact lookup: the saved assistant reply right after a known saved user message.
async function fetchReplyAfter(chatId, userMessageId, reply) {
  const expected = (reply || "").trim();
  if (!userMessageId || !expected) return null;

  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const row = await api.getReplyAfter(chatId, userMessageId);
      if (
        row &&
        row.role === "assistant" &&
        (row.content || "").trim() === expected
      ) {
        return row;
      }
      return null;
    } catch {
      /* not saved yet, or it was never saved */
    }
    await wait(400);
  }

  return null;
}

// Legacy fallback (only used if the server did not return a message ID)
async function fetchSaved(chatId, reply) {
  const probe = (reply || "").trim().slice(0, 30);
  if (!probe) return null;

  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const rows = await api.getMessages(chatId);
      const last = rows[rows.length - 1];
      const prev = rows[rows.length - 2];

      if (
        last &&
        last.role === "assistant" &&
        (last.content || "").trim().slice(0, 30) === probe
      ) {
        return {
          assistant: last,
          user: prev && prev.role === "user" ? prev : null,
        };
      }
    } catch {
      /* retry */
    }
    await wait(500);
  }

  return null;
}

// Messages plus the "replaced by an edit" markers.
async function fetchChatRows(chatId) {
  const [rows, sup] = await Promise.all([
    api.getMessages(chatId),
    api.getSuperseded(chatId).catch(() => null),
  ]);
  const hidden = new Set(sup?.message_ids || []);
  return rows.map((r) => (hidden.has(r.id) ? { ...r, superseded: true } : r));
}

const isUnsavedAssistant = (m) =>
  m.role === "assistant" && (m.failedSend || m.failedRetry || m.unsavedRetry);

export function useChat(chatId, { onCreated, onTouched, depth } = {}) {
  const [messages, setMessages] = useState([]);
  const [mode, setMode] = useState("friend");
  const [loading, setLoading] = useState(false);
  const [streamingId, setStreamingId] = useState(null);
  const [retryingUserId, setRetryingUserId] = useState(null);
  const [error, setError] = useState("");

  const activeRef = useRef(chatId);
  const skipLoadRef = useRef(null);
  const busyRef = useRef(false);
  const depthRef = useRef(depth || "standard");

  useEffect(() => {
    depthRef.current = depth || "standard";
  }, [depth]);

  useEffect(() => {
    activeRef.current = chatId;
    setError("");

    if (!chatId) {
      setMessages([]);
      setLoading(false);
      return;
    }

    if (skipLoadRef.current === chatId) {
      skipLoadRef.current = null;
      return;
    }

    let cancelled = false;
    setLoading(true);
    setMessages([]);

    fetchChatRows(chatId)
      .then((rows) => !cancelled && setMessages(rows))
      .catch((e) => !cancelled && setError(e.message))
      .finally(() => !cancelled && setLoading(false));

    return () => {
      cancelled = true;
    };
  }, [chatId]);

  function patchMessage(id, matcher, updater) {
    if (activeRef.current !== id) return;

    setMessages((prev) =>
      prev.map((m) => (matcher(m) ? updater(m) : m))
    );
  }

  async function reloadMessages(id) {
    const rows = await fetchChatRows(id);
    if (activeRef.current === id) {
      setMessages(rows);
    }
  }

  function userMessageIdForLegacy(info) {
    return info?.userMessageId ?? null;
  }

  // Runs after a reply. It swaps temporary IDs for real saved IDs,
  // attaches memories_used, and marks voice messages.
  async function attachMeta(id, info, keys, opts, reply) {
    if (info?.framed && info.status === "done" && info.assistantMessageId) {
      const savedUserId = info.userMessageId;
      const savedAssistantId = Number(info.assistantMessageId);
      const memoriesUsed = Array.isArray(info.memoriesUsed) ? info.memoriesUsed : [];
      const dur = opts.voice ? estimateDuration(reply) : undefined;

      if (activeRef.current === id) {
        setMessages((prev) =>
          prev.map((m) => {
            if (m.id === keys.assistant || m.clientKey === keys.assistant) {
              return {
                ...m,
                id: savedAssistantId,
                clientKey: savedAssistantId,
                pending: false,
                failedSend: false,
                failedRetry: false,
                unsavedRetry: false,
                content: info.reply || m.content || reply,
                memories_used: memoriesUsed,
                ...(opts.voice ? { duration: dur, transcript: reply } : {}),
              };
            }

            if (
              savedUserId &&
              (m.id === keys.user || m.clientKey === keys.user)
            ) {
              return { ...m, id: savedUserId, clientKey: savedUserId };
            }

            return m;
          })
        );
      }

      if (opts.voice) {
        const items = [{ id: savedAssistantId, duration: dur }];
        if (savedUserId) {
          items.unshift({ id: savedUserId, duration: opts.duration });
        }

        voiceApi
          .mark({ chat_id: id, kind: opts.voice, messages: items })
          .catch(() => {});
      }

      return;
    }

    if (info?.framed && info.status === "error") {
      if (activeRef.current === id) {
        setMessages((prev) =>
          prev.map((m) => {
            if (
              info.userMessageId &&
              (m.id === keys.user || m.clientKey === keys.user)
            ) {
              return {
                ...m,
                id: info.userMessageId,
                clientKey: info.userMessageId,
              };
            }

            if (m.id === keys.assistant || m.clientKey === keys.assistant) {
              return {
                ...m,
                pending: false,
                failedSend: true,
                unsavedRetry: true,
              };
            }

            return m;
          })
        );
      }

      setError(info.error || "Nova couldn't finish that answer.");
      return;
    }

    // Legacy fallback for an older backend/plain-text stream.
    let assistant = null;
    let userId = null;
    let swap = false;

    const exact = await fetchReplyAfter(id, userMessageIdForLegacy(info), reply);

    if (exact) {
      assistant = exact;
      userId = info?.userMessageId || null;
      swap = !opts.voice;
    } else if (!info?.userMessageId) {
      const saved = await fetchSaved(id, reply);
      if (saved) {
        assistant = saved.assistant;
        userId = saved.user ? saved.user.id : null;
      }
    }

    if (!assistant) {
      patchMessage(
        id,
        (m) => m.id === keys.assistant || m.clientKey === keys.assistant,
        (m) => ({ ...m, pending: false, failedSend: true, unsavedRetry: true })
      );
      return;
    }

    const dur = opts.voice ? estimateDuration(reply) : undefined;

    if (activeRef.current === id) {
      setMessages((prev) =>
        prev.map((m) => {
          if (m.id === keys.assistant || m.clientKey === keys.assistant) {
            return {
              ...m,
              ...(swap ? { id: assistant.id, clientKey: assistant.id } : {}),
              pending: false,
              memories_used: assistant.memories_used,
              ...(opts.voice ? { duration: dur, transcript: reply } : {}),
            };
          }

          if (
            swap &&
            userId &&
            (m.id === keys.user || m.clientKey === keys.user)
          ) {
            return { ...m, id: userId, clientKey: userId };
          }

          return m;
        })
      );
    }

    if (opts.voice) {
      const items = [{ id: assistant.id, duration: dur }];
      if (userId) items.unshift({ id: userId, duration: opts.duration });

      voiceApi
        .mark({ chat_id: id, kind: opts.voice, messages: items })
        .catch(() => {});
    }
  }

  async function send(text, modeOverride, opts = {}) {
    const content = text.trim();
    const files = opts.files || [];

    if ((!content && files.length === 0) || busyRef.current) return null;

    busyRef.current = true;

    const useMode = modeOverride || mode;
    setMode(useMode);
    setError("");

    let id = chatId;
    let result = null;
    let assistantKey = null; // declared here so the catch block can use it

    try {
      if (!id) {
        const chat = await api.createChat({ mode: useMode });
        id = chat.id;
        skipLoadRef.current = id;
        onCreated(chat);
      }

      activeRef.current = id;

      let uploadedAttachments = opts.attachments || [];

      if (files.length) {
        try {
          uploadedAttachments = await api.uploadAttachments(id, files);
        } catch (e) {
          setError(e.message || "Attachment upload failed");
          return null;
        }
      }

      const attachmentIds = uploadedAttachments.map((a) => a.id);
      const stamp = Date.now();
      const now = new Date().toISOString();
      const userKey = `u-${stamp}`;
      assistantKey = `a-${stamp}`;
      const pendingKey = assistantKey;
      const kind = opts.voice || "text";

      setMessages((prev) => [
        ...prev,
        {
          id: userKey,
          clientKey: userKey,
          role: "user",
          content,
          type: kind,
          transcript: opts.voice ? content : undefined,
          duration: opts.duration,
          created_at: now,
          attachments: uploadedAttachments,
        },
        {
          id: pendingKey,
          clientKey: pendingKey,
          role: "assistant",
          content: "",
          type: kind,
          pending: true,
          created_at: now,
        },
      ]);

      setStreamingId(id);

      let acc = "";

      const info = await streamMessage(
        id,
        content,
        useMode,
        (piece) => {
          acc += piece;
          opts.onToken?.(acc);

          patchMessage(
            id,
            (m) => m.clientKey === pendingKey || m.id === pendingKey,
            (m) => ({ ...m, content: acc })
          );
        },
        attachmentIds,
        depthRef.current
      );

      result = { reply: acc, key: pendingKey, status: info.status };

      await attachMeta(
        id,
        info,
        { user: userKey, assistant: pendingKey },
        opts,
        acc
      );
    } catch (e) {
      setError(e.message || "Something went wrong");

      if (assistantKey && activeRef.current === id) {
        const failedKey = assistantKey;

        setMessages((prev) =>
          prev.flatMap((m) => {
            if (m.clientKey !== failedKey && m.id !== failedKey) {
              return [m];
            }

            if (!m.content) {
              return [];
            }

            return [
              { ...m, pending: false, failedSend: true, unsavedRetry: true },
            ];
          })
        );
      }
    } finally {
      busyRef.current = false;
      setStreamingId(null);
      onTouched();
    }

    return result;
  }

  async function retry(userMessage) {
    const uid = Number(userMessage?.id);

    if (!chatId || !Number.isInteger(uid) || uid <= 0 || busyRef.current) {
      return null;
    }

    const id = chatId;
    const stamp = Date.now();
    const assistantKey = `retry-${uid}-${stamp}`;
    const now = new Date().toISOString();
    let acc = "";
    let result = null;

    busyRef.current = true;
    activeRef.current = id;
    setError("");
    setStreamingId(id);
    setRetryingUserId(uid);

    setMessages((prev) => {
      const targetIndex = prev.findIndex(
        (m) => m.id === uid || m.clientKey === uid
      );

      const cleaned = prev.filter(
        (m, index) => !(index > targetIndex && isUnsavedAssistant(m))
      );

      return [
        ...cleaned,
        {
          id: assistantKey,
          clientKey: assistantKey,
          role: "assistant",
          content: "",
          type: "text",
          pending: true,
          retrying: true,
          created_at: now,
        },
      ];
    });

    const markFailed = () =>
      patchMessage(
        id,
        (m) => m.clientKey === assistantKey || m.id === assistantKey,
        (m) => ({
          ...m,
          pending: false,
          retrying: false,
          failedRetry: true,
          unsavedRetry: true,
        })
      );

    try {
      const info = await streamRetryMessage(
        id,
        uid,
        (piece) => {
          acc += piece;

          patchMessage(
            id,
            (m) => m.clientKey === assistantKey || m.id === assistantKey,
            (m) => ({ ...m, content: acc })
          );
        },
        depthRef.current
      );

      if (info.status === "done" && info.assistantMessageId) {
        const savedAssistantId = Number(info.assistantMessageId);
        const memoriesUsed = Array.isArray(info.memoriesUsed)
          ? info.memoriesUsed
          : [];

        patchMessage(
          id,
          (m) => m.clientKey === assistantKey || m.id === assistantKey,
          (m) => ({
            ...m,
            id: savedAssistantId,
            clientKey: savedAssistantId,
            content: info.reply || acc,
            pending: false,
            retrying: false,
            failedRetry: false,
            failedSend: false,
            unsavedRetry: false,
            memories_used: memoriesUsed,
            created_at: new Date().toISOString(),
          })
        );

        result = { reply: acc, key: assistantKey, status: "done" };
      } else {
        markFailed();
        setError(info.error || "Nova couldn't refresh that answer.");
        result = { reply: acc, key: assistantKey, error: info.error };
      }
    } catch (e) {
      markFailed();
      setError(e.message || "Nova couldn't refresh that answer.");

      if (/already has a reply|already replying|replaced by an edit/i.test(e.message || "")) {
        reloadMessages(id).catch(() => {});
      }
    } finally {
      busyRef.current = false;
      setStreamingId(null);
      setRetryingUserId(null);
      onTouched();
    }

    return result;
  }

  // Edit the latest typed message. Resolves true once the server accepted it.
  async function edit(userMessage, newText) {
    const uid = Number(userMessage?.id);
    const content = (newText || "").trim();
    const hasAttachments = (userMessage?.attachments?.length || 0) > 0;

    if (!chatId || !Number.isInteger(uid) || uid <= 0 || busyRef.current) {
      return false;
    }

    if (!content && !hasAttachments) {
      setError("A message can't be empty.");
      return false;
    }

    const id = chatId;
    const stamp = Date.now();
    const assistantKey = `edit-${uid}-${stamp}`;
    let acc = "";
    let accepted = false;

    busyRef.current = true;
    activeRef.current = id;
    setError("");
    setStreamingId(id);

    const markFailed = () =>
      patchMessage(
        id,
        (m) => m.clientKey === assistantKey || m.id === assistantKey,
        (m) => ({
          ...m,
          pending: false,
          failedRetry: true,
          unsavedRetry: true,
        })
      );

    try {
      const info = await streamEditMessage(
        id,
        uid,
        content,
        (piece) => {
          acc += piece;

          patchMessage(
            id,
            (m) => m.clientKey === assistantKey || m.id === assistantKey,
            (m) => ({ ...m, content: acc })
          );
        },
        (meta) => {
          // The server saved the edit: show the new message and mark the old pair.
          accepted = true;
          if (activeRef.current !== id) return;

          const hidden = new Set(meta.superseded_ids || []);
          const newUserId = Number(meta.user_message_id);
          const now = new Date().toISOString();

          setMessages((prev) => [
            ...prev
              .filter((m) => !isUnsavedAssistant(m))
              .map((m) => (hidden.has(m.id) ? { ...m, superseded: true } : m)),
            {
              id: newUserId,
              clientKey: newUserId,
              role: "user",
              content: content || "Shared attached files.",
              type: "text",
              created_at: now,
              attachments: meta.attachments || [],
            },
            {
              id: assistantKey,
              clientKey: assistantKey,
              role: "assistant",
              content: "",
              type: "text",
              pending: true,
              created_at: now,
            },
          ]);
        },
        depthRef.current
      );

      if (info.status === "done" && info.assistantMessageId) {
        const savedAssistantId = Number(info.assistantMessageId);

        patchMessage(
          id,
          (m) => m.clientKey === assistantKey || m.id === assistantKey,
          (m) => ({
            ...m,
            id: savedAssistantId,
            clientKey: savedAssistantId,
            content: info.reply || acc,
            pending: false,
            failedRetry: false,
            unsavedRetry: false,
            memories_used: Array.isArray(info.memoriesUsed)
              ? info.memoriesUsed
              : [],
            created_at: new Date().toISOString(),
          })
        );
      } else {
        markFailed();
        setError(info.error || "Nova couldn't answer the edited message.");
      }
    } catch (e) {
      setError(e.message || "Couldn't edit that message.");
      markFailed();
      // The server state is the truth after any failure.
      reloadMessages(id).catch(() => {});
    } finally {
      busyRef.current = false;
      setStreamingId(null);
      onTouched();
    }

    return accepted;
  }

  const view = useMemo(() => groupCalls(messages), [messages]);

  return {
    messages: view,
    mode,
    setMode,
    loading,
    error,
    send,
    retry,
    edit,
    retryingUserId,
    streaming: streamingId !== null,
    streamingHere: streamingId !== null && streamingId === chatId,
  };
}
