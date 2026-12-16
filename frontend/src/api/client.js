const API = import.meta.env.VITE_API_URL || "http://127.0.0.1:8000";
const TOKEN_KEY = "nova_token";

export const getToken = () => localStorage.getItem(TOKEN_KEY);

export const setToken = (token) => {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
};

let onUnauthorized = () => {};

export const setUnauthorizedHandler = (fn) => {
  onUnauthorized = fn;
};

async function readError(res) {
  try {
    const data = await res.json();
    if (typeof data.detail === "string") return data.detail;
    if (Array.isArray(data.detail)) {
      return data.detail.map((d) => d.msg).join(", ");
    }
  } catch {
    /* ignore */
  }
  return `Request failed (${res.status})`;
}

function positiveInt(value) {
  const n = Number(value);
  return Number.isInteger(n) && n > 0 ? n : null;
}

async function request(path, { method = "GET", body, auth = true } = {}) {
  const headers = {};
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (auth && getToken()) headers.Authorization = `Bearer ${getToken()}`;

  let res;

  try {
    res = await fetch(`${API}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new Error("Can't reach the server. Is the backend running?");
  }

  if (res.status === 401 && auth) onUnauthorized();
  if (!res.ok) throw new Error(await readError(res));
  if (res.status === 204) return null;

  return res.json();
}

export const api = {
  register: (data) =>
    request("/auth/register", { method: "POST", body: data, auth: false }),

  login: (data) =>
    request("/auth/login", { method: "POST", body: data, auth: false }),

  me: () => request("/auth/me"),

  listChats: () => request("/chats"),

  createChat: (data) =>
    request("/chats", { method: "POST", body: data }),

  deleteChat: (id) =>
    request(`/chats/${id}`, { method: "DELETE" }),

  getMessages: (id) =>
    request(`/chats/${id}/messages`),

  // IDs of messages that were replaced by an edit
  getSuperseded: (id) =>
    request(`/chats/${id}/superseded`),

  getReplyAfter: (chatId, userMessageId) =>
    request(`/chats/${chatId}/messages/${userMessageId}/reply`),

  listDoubts: (chatId) =>
    request(`/chats/${chatId}/doubts`),

  getDoubtThread: (chatId, messageId) =>
    request(`/chats/${chatId}/messages/${messageId}/doubts`),

  askDoubt: (chatId, messageId, content) =>
    request(`/chats/${chatId}/messages/${messageId}/doubts`, {
      method: "POST",
      body: { content },
    }),

  clearDoubtThread: (chatId, messageId) =>
    request(`/chats/${chatId}/messages/${messageId}/doubts`, {
      method: "DELETE",
    }),

  uploadAttachments: async (chatId, files) => {
    const form = new FormData();
    for (const file of files) form.append("files", file);

    const res = await fetch(`${API}/chats/${chatId}/attachments`, {
      method: "POST",
      headers: getToken() ? { Authorization: `Bearer ${getToken()}` } : {},
      body: form,
    });

    if (res.status === 401) onUnauthorized();
    if (!res.ok) throw new Error(await readError(res));

    return res.json();
  },

  attachmentBlobUrl: async (chatId, attachmentId) => {
    const res = await fetch(
      `${API}/chats/${chatId}/attachments/${attachmentId}`,
      {
        headers: getToken() ? { Authorization: `Bearer ${getToken()}` } : {},
      }
    );

    if (res.status === 401) onUnauthorized();
    if (!res.ok) throw new Error(await readError(res));

    const blob = await res.blob();
    return URL.createObjectURL(blob);
  },
};

async function readStream(res, onChunk, onMeta) {
  const userMessageId = positiveInt(res.headers.get("X-User-Message-Id"));

  // Content-Type is readable by the browser. Custom headers may be hidden
  // unless the backend exposes them through CORS.
  const contentType = (res.headers.get("content-type") || "").toLowerCase();
  const framed =
    contentType.includes("ndjson") ||
    res.headers.get("X-Nova-Stream") === "jsonl";

  const info = {
    framed,
    status: null,
    userMessageId,
    assistantMessageId: null,
    memoriesUsed: [],
    error: null,
    reply: "",
  };

  if (!res.body?.getReader) {
    throw new Error("Streaming is not supported in this browser.");
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let acc = "";

  function handleFrame(rawLine) {
    const line = rawLine.trim();
    if (!line) return;

    let event;
    try {
      event = JSON.parse(line);
    } catch {
      return;
    }

    if (event.type === "meta") {
      onMeta?.(event);
      return;
    }

    if (event.type === "chunk") {
      const text = typeof event.text === "string" ? event.text : "";
      if (text) {
        acc += text;
        onChunk(text);
      }
      return;
    }

    if (event.type === "done") {
      info.status = "done";
      info.userMessageId =
        positiveInt(event.user_message_id) || info.userMessageId;
      info.assistantMessageId = positiveInt(event.assistant_message_id);
      info.memoriesUsed = Array.isArray(event.memories_used)
        ? event.memories_used
        : [];
      info.reply = typeof event.reply === "string" ? event.reply : acc;
      return;
    }

    if (event.type === "error") {
      info.status = "error";
      info.error = event.message || "Nova couldn't finish the answer.";
      info.reply = acc;
    }
  }

  if (framed) {
    let buffer = "";

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });

      let index;
      while ((index = buffer.indexOf("\n")) !== -1) {
        const line = buffer.slice(0, index);
        buffer = buffer.slice(index + 1);
        handleFrame(line);
      }
    }

    buffer += decoder.decode();
    if (buffer.trim()) handleFrame(buffer);
  } else {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      const text = decoder.decode(value, { stream: true });
      if (text) {
        acc += text;
        onChunk(text);
      }
    }

    acc += decoder.decode();
    info.reply = acc;
  }

  if (!info.reply) info.reply = acc;
  return info;
}

export async function streamMessage(
  chatId,
  content,
  mode,
  onChunk,
  attachmentIds = [],
  depth = null
) {
  let res;

  try {
    res = await fetch(`${API}/chats/${chatId}/message`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${getToken()}`,
      },
      body: JSON.stringify({
        content: content || "",
        mode,
        depth: depth || null,
        attachment_ids: attachmentIds,
      }),
    });
  } catch {
    throw new Error("Can't reach the server. Is the backend running?");
  }

  if (res.status === 401) onUnauthorized();
  if (!res.ok) throw new Error(await readError(res));

  return readStream(res, onChunk);
}

export async function streamRetryMessage(
  chatId,
  userMessageId,
  onChunk,
  depth = null
) {
  let res;

  try {
    res = await fetch(
      `${API}/chats/${chatId}/messages/${userMessageId}/retry`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${getToken()}`,
        },
        body: JSON.stringify({ depth: depth || null }),
      }
    );
  } catch {
    throw new Error("Can't reach the server. Is the backend running?");
  }

  if (res.status === 401) onUnauthorized();
  if (!res.ok) throw new Error(await readError(res));

  return readStream(res, onChunk);
}

/**
 * Edits the latest user message. The first stream event ("meta") confirms the
 * edit was saved; chunks and the final done/error event follow.
 */
export async function streamEditMessage(
  chatId,
  userMessageId,
  content,
  onChunk,
  onMeta,
  depth = null
) {
  let res;

  try {
    res = await fetch(
      `${API}/chats/${chatId}/messages/${userMessageId}/edit`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${getToken()}`,
        },
        body: JSON.stringify({ content, depth: depth || null }),
      }
    );
  } catch {
    throw new Error("Can't reach the server. Is the backend running?");
  }

  if (res.status === 401) onUnauthorized();
  if (!res.ok) throw new Error(await readError(res));

  return readStream(res, onChunk, onMeta);
}
