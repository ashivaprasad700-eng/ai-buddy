import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { api, getToken, setToken, setUnauthorizedHandler } from "../api/client";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(!!getToken());

  const logout = useCallback(() => {
    setToken(null);
    setUser(null);
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(logout);
    if (!getToken()) return;
    api
      .me()
      .then(setUser)
      .catch(() => {}) // a 401 is handled by the unauthorized handler
      .finally(() => setLoading(false));
  }, [logout]);

  async function finish(request) {
    const data = await request;
    setToken(data.access_token);
    setUser(data.user);
  }

  const login = (email, password) => finish(api.login({ email, password }));
  const register = (name, email, password) => finish(api.register({ name, email, password }));

  return (
    <AuthContext.Provider value={{ user, loading, login, register, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}