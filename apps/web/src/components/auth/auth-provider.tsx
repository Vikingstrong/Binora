"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";

export type CurrentUser = {
  id: string;
  email: string;
  role: "MEMBER" | "ADMIN" | "OWNER";
  developerId: string | null;
  viewBalance: number;
};
type AuthState = {
  status: "loading" | "guest" | "authenticated" | "unavailable";
  user: CurrentUser | null;
};
const AuthContext = createContext<{
  state: AuthState;
  reload: () => Promise<void>;
  accept: (user: CurrentUser | null) => void;
  logout: () => Promise<void>;
  logoutPending: boolean;
} | null>(null);

export async function authRequest(
  path: string,
  method: "POST" | "PUT" | "DELETE",
  data: unknown,
) {
  const response = await fetch(`/api/auth/${path}`, {
    method,
    headers: { "Content-Type": "application/json", "X-Binora-Request": "1" },
    credentials: "same-origin",
    cache: "no-store",
    body: JSON.stringify(data),
    signal: AbortSignal.timeout(16000),
  });
  const result = response.status === 204 ? null : await response.json();
  if (!response.ok)
    throw new Error(result?.error?.message ?? "Не удалось выполнить запрос");
  return result;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({
    status: "loading",
    user: null,
  });
  const generation = useRef(0);
  const leaving = useRef(false);
  const [logoutPending, setLogoutPending] = useState(false);
  const accept = useCallback((user: CurrentUser | null) => {
    generation.current++;
    setState({ user, status: user ? "authenticated" : "guest" });
  }, []);
  const logout = useCallback(async () => {
    if (leaving.current) return;
    leaving.current = true;
    setLogoutPending(true);
    try {
      await authRequest("logout", "POST", {});
      accept(null);
    } finally {
      leaving.current = false;
      setLogoutPending(false);
    }
  }, [accept]);
  const invalidate = useCallback(() => {
    generation.current++;
  }, []);
  const reload = useCallback(() => {
    const requestGeneration = ++generation.current;
    return fetch("/api/auth/me", {
      credentials: "same-origin",
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
    })
      .then(async (response) => {
        const user = response.ok
          ? ((await response.json()) as CurrentUser)
          : null;
        if (generation.current === requestGeneration)
          setState({
            user,
            status: response.ok
              ? "authenticated"
              : response.status === 401
                ? "guest"
                : "unavailable",
          });
      })
      .catch(() => {
        if (generation.current === requestGeneration)
          setState({ user: null, status: "unavailable" });
      });
  }, []);
  useEffect(() => {
    void reload();
    const focus = () => {
      void reload();
    };
    window.addEventListener("focus", focus);
    const refresh = () => {
      if (document.visibilityState === "visible") void reload();
    };
    document.addEventListener("visibilitychange", refresh);
    const interval = window.setInterval(refresh, 30000);
    return () => {
      invalidate();
      window.removeEventListener("focus", focus);
      document.removeEventListener("visibilitychange", refresh);
      window.clearInterval(interval);
    };
  }, [reload, invalidate]);
  return (
    <AuthContext.Provider
      value={{ state, accept, reload, logout, logoutPending }}
    >
      {children}
    </AuthContext.Provider>
  );
}
export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error("AuthProvider is required");
  return context;
}
