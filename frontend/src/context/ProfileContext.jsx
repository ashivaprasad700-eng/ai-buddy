import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { useAuth } from "./AuthContext";
import { profileApi } from "../api/novaApi";

const Ctx = createContext(null);

export function ProfileProvider({ children }) {
  const { user } = useAuth();
  const [profile, setProfile] = useState(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    if (!user) {
      setProfile(null);
      setLoaded(false);
      return;
    }
    let cancelled = false;
    setLoaded(false);
    profileApi
      .get()
      .then((p) => !cancelled && setProfile(p))
      .catch(() => {})
      .finally(() => !cancelled && setLoaded(true));
    return () => {
      cancelled = true;
    };
  }, [user]);

  const save = useCallback(async (data) => {
    const updated = await profileApi.save(data);
    setProfile(updated);
    return updated;
  }, []);

  return <Ctx.Provider value={{ profile, loaded, save }}>{children}</Ctx.Provider>;
}

export const useProfile = () => useContext(Ctx);