import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { apiFetch, setStoredToken } from "../lib/api";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  const refreshUser = useCallback(async () => {
    try {
      const data = await apiFetch("/api/auth/me");
      setUser(data.user || null);
      return data.user || null;
    } catch {
      setUser(null);
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshUser();
  }, [refreshUser]);

  const login = useCallback(async ({ email, password, expectedRole }) => {
    const data = await apiFetch("/api/auth/login", {
      method: "POST",
      body: { email, password, expected_role: expectedRole },
    });
    if (data.token) setStoredToken(data.token);
    setUser(data.user);
    return data.user;
  }, []);

  const registerStudent = useCallback(async ({ name, email, phone, password }) => {
    const data = await apiFetch("/api/auth/register", {
      method: "POST",
      body: { name, email, phone, password },
    });
    if (data.token) setStoredToken(data.token);
    setUser(data.user);
    return data.user;
  }, []);

  const logout = useCallback(async () => {
    try {
      await apiFetch("/api/auth/logout", { method: "POST" });
    } catch {
      // ignore
    }
    setStoredToken("");
    setUser(null);
  }, []);

  return (
    <AuthContext.Provider value={{ user, loading, login, registerStudent, logout, refreshUser }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
