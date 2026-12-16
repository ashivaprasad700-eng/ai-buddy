const API = import.meta.env.VITE_API_URL || "http://127.0.0.1:8000";

async function req(path, options = {}) {
  const token = localStorage.getItem("nova_token");

  const res = await fetch(API + path, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...options.headers,
    },
  });

  if (!res.ok) {
    let detail = "";

    try {
      const body = await res.json();
      detail = typeof body.detail === "string"
        ? body.detail
        : JSON.stringify(body.detail);
    } catch {
      /* ignore */
    }

    throw new Error(detail || `Request failed (${res.status})`);
  }

  const text = await res.text();
  return text ? JSON.parse(text) : null;
}

const post = (path, body) =>
  req(path, { method: "POST", body: JSON.stringify(body) });

export const profileApi = {
  get: () => req("/profile"),
  save: (body) => req("/profile", { method: "PUT", body: JSON.stringify(body) }),
};

export const memoryApi = {
  list: () => req("/memory"),
  update: (id, fields) =>
    req(`/memory/${id}`, { method: "PUT", body: JSON.stringify(fields) }),
  remove: (id) => req(`/memory/${id}`, { method: "DELETE" }),
};

export const messagesApi = {
  list: (chatId) => req(`/chats/${chatId}/messages`),
};

export const statsApi = {
  get: () => req("/stats"),
};

export const voiceApi = {
  mark: (body) => post("/voice/mark", body),
};

export const studyApi = {
  summary: () => req("/study/summary"),
  dueCards: () => req("/study/flashcards/due"),
  generateCards: (topic) => post("/study/flashcards/generate", { topic }),
  reviewCard: (id, correct) =>
    post(`/study/flashcards/${id}/review`, { correct }),
  generateQuiz: (topic) => post("/study/quiz/generate", { topic }),
  submitQuiz: (id, answers) => post(`/study/quiz/${id}/submit`, { answers }),
  mistakes: () => req("/study/mistakes"),
  updateMistake: (id, fixed) =>
    req(`/study/mistakes/${id}`, {
      method: "PATCH",
      body: JSON.stringify({ fixed }),
    }),
  mistakeToCard: (id) => post(`/study/mistakes/${id}/flashcard`, {}),
  saveSession: (body) => post("/study/sessions", body),
  moods: () => req("/study/mood"),
  saveMood: (body) => post("/study/mood", body),
};

export const reflectionApi = {
  list: () => req("/reflections"),
  generate: (kind) =>
    post("/reflections", {
      kind,
      timezone_offset: new Date().getTimezoneOffset(),
    }),
  remove: (id) => req(`/reflections/${id}`, { method: "DELETE" }),
};