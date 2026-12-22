import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import {
  getStoredToken,
  setStoredToken,
  setUnauthorizedHandler,
} from "../services/api";
import {
  fetchMeRequest,
  loginRequest,
  signupRequest,
} from "../services/authService";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [token, setToken] = useState(() => getStoredToken());
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(() => Boolean(getStoredToken()));
  const [sessionNotice, setSessionNotice] = useState(null);

  const clearAuth = useCallback((notice = null) => {
    setStoredToken(null);
    setToken(null);
    setUser(null);
    setSessionNotice(notice);
  }, []);

  useEffect(() => {
    setUnauthorizedHandler((code, message) => {
      if (code === "TOKEN_EXPIRED") {
        clearAuth(message || "Your session expired. Please sign in again.");
      } else {
        clearAuth("Your session is no longer valid. Please sign in again.");
      }
    });
    return () => setUnauthorizedHandler(null);
  }, [clearAuth]);

  useEffect(() => {
    let active = true;
    const saved = getStoredToken();
    if (!saved) {
      setLoading(false);
      return undefined;
    }

    fetchMeRequest()
      .then((data) => {
        if (!active) return;
        setUser(data.user || null);
        setToken(saved);
        setSessionNotice(null);
      })
      .catch((err) => {
        if (!active) return;
        const status = err.response?.status;
        if (status === 401) {
          clearAuth("Your session expired. Please sign in again.");
        }
        // Keep token on transient network error (offline PWA support)
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [clearAuth]);

  const login = useCallback(async ({ email, password }) => {
    const data = await loginRequest({ email, password });
    setStoredToken(data.token);
    setToken(data.token);
    setUser(data.user);
    setSessionNotice(null);
    return data;
  }, []);

  const signup = useCallback(async ({ name, email, password }) => {
    const data = await signupRequest({ name, email, password });
    setStoredToken(data.token);
    setToken(data.token);
    setUser(data.user);
    setSessionNotice(null);
    return data;
  }, []);

  const logout = useCallback(() => {
    clearAuth(null);
  }, [clearAuth]);

  const clearNotice = useCallback(() => setSessionNotice(null), []);

  const value = useMemo(
    () => ({
      token,
      user,
      loading,
      sessionNotice,
      isAuthenticated: Boolean(token && user),
      isAdmin: Boolean(user && user.role === "admin"),
      isFan: Boolean(user && user.role === "fan"),
      login,
      signup,
      logout,
      clearNotice,
    }),
    [clearNotice, loading, login, logout, sessionNotice, signup, token, user]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside an AuthProvider.");
  }
  return ctx;
}
