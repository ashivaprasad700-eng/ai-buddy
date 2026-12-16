import {
  createContext, useCallback, useContext, useEffect, useMemo, useRef, useState,
} from "react";
import { useAuth } from "./AuthContext";
import { memoryApi } from "../api/novaApi";

const Ctx = createContext(null);

export function MemoryProvider({ children }) {
  const { user } = useAuth();
  const [memories, setMemories] = useState([]);
  const [traits, setTraits] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const lastLoad = useRef(0);

  const reload = useCallback(async () => {
    lastLoad.current = Date.now();
    setLoading(true);
    try {
      const data = await memoryApi.list();
      setMemories(data?.memories || []);
      setTraits(data?.traits || []);
      setError("");
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, []);

  // refresh at most once every 15s (used by the chips when they see an unknown id)
  const ensureFresh = useCallback(() => {
    if (Date.now() - lastLoad.current > 15000) reload();
  }, [reload]);

  useEffect(() => {
    if (user) reload();
    else {
      setMemories([]);
      setTraits([]);
    }
  }, [user, reload]);

  const update = useCallback(async (id, data) => {
    const updated = await memoryApi.update(id, data);
    setMemories((list) =>
      list.map((m) =>
        m.id === id ? { ...m, ...(updated && updated.id ? updated : data) } : m
      )
    );
  }, []);

  const remove = useCallback(async (id) => {
    await memoryApi.remove(id);
    setMemories((list) => list.filter((m) => m.id !== id));
  }, []);

  const byId = useMemo(
    () => Object.fromEntries(memories.map((m) => [m.id, m])),
    [memories]
  );

  return (
    <Ctx.Provider value={{ memories, traits, byId, loading, error, reload, ensureFresh, update, remove }}>
      {children}
    </Ctx.Provider>
  );
}

export const useMemories = () => useContext(Ctx);