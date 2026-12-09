import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { ApiError, requestJson } from "../lib/api";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [auth, setAuth] = useState({
    status: "loading",
    user: null,
    error: null,
  });

  const refreshAuth = useCallback(async ({ signal } = {}) => {
    setAuth({ status: "loading", user: null, error: null });
    try {
      const result = await requestJson("/api/v1/auth/me", { signal });
      if (!result?.user || typeof result.user.role !== "string") {
        throw new Error("The session response did not contain a valid user.");
      }
      setAuth({ status: "authenticated", user: result.user, error: null });
      return result.user;
    } catch (error) {
      if (error.name === "AbortError") {
        return null;
      }
      if (error instanceof ApiError && error.status === 401) {
        setAuth({ status: "unauthenticated", user: null, error: null });
        return null;
      }
      setAuth({ status: "error", user: null, error });
      return null;
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    refreshAuth({ signal: controller.signal });
    return () => controller.abort();
  }, [refreshAuth]);

  const logout = useCallback(async () => {
    await requestJson("/api/v1/auth/logout", { method: "POST" });
    setAuth({ status: "unauthenticated", user: null, error: null });
  }, []);

  const value = useMemo(
    () => ({ ...auth, refreshAuth, logout }),
    [auth, refreshAuth, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) {
    throw new Error("useAuth must be used within an AuthProvider.");
  }
  return value;
}
