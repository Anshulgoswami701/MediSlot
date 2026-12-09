import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { AUTH_EXPIRED_EVENT, ApiError, requestJson } from "../lib/api";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const authRequestSequence = useRef(0);
  const [auth, setAuth] = useState({
    status: "loading",
    user: null,
    error: null,
  });

  const refreshAuth = useCallback(async ({ signal } = {}) => {
    const sequence = ++authRequestSequence.current;
    setAuth({ status: "loading", user: null, error: null });
    try {
      const result = await requestJson("/api/v1/auth/me", { signal });
      if (!result?.user || typeof result.user.role !== "string") {
        throw new Error("The session response did not contain a valid user.");
      }
      if (sequence !== authRequestSequence.current) {
        return null;
      }
      setAuth({ status: "authenticated", user: result.user, error: null });
      return result.user;
    } catch (error) {
      if (sequence !== authRequestSequence.current) {
        return null;
      }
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

  useEffect(() => {
    function handleAuthExpired() {
      authRequestSequence.current += 1;
      setAuth({ status: "unauthenticated", user: null, error: null });
    }

    window.addEventListener(AUTH_EXPIRED_EVENT, handleAuthExpired);
    return () => window.removeEventListener(AUTH_EXPIRED_EVENT, handleAuthExpired);
  }, []);

  const login = useCallback(async (credentials) => {
    const result = await requestJson("/api/v1/auth/login", {
      method: "POST",
      body: credentials,
    });
    const roles = new Set(["patient", "doctor", "admin"]);
    if (
      !result?.user
      || typeof result.user.role !== "string"
      || !roles.has(result.user.role)
      || typeof result.redirect_url !== "string"
    ) {
      throw new Error("The sign-in response was invalid.");
    }

    authRequestSequence.current += 1;
    setAuth({ status: "authenticated", user: result.user, error: null });
    return result;
  }, []);

  const logout = useCallback(async () => {
    authRequestSequence.current += 1;
    await requestJson("/api/v1/auth/logout", { method: "POST" });
    setAuth({ status: "unauthenticated", user: null, error: null });
  }, []);

  const value = useMemo(
    () => ({ ...auth, refreshAuth, login, logout }),
    [auth, refreshAuth, login, logout],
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
