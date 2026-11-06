"use client";

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { api, clearTokens, hasSession } from "./api";
import type { Binding, User } from "./types";

type Me = { user: User; bindings: Binding[]; orgPermissions: string[] };

type AuthState = {
  me: Me | null;
  loading: boolean;
  reload: () => Promise<void>;
  can: (permission: string) => boolean;
  hasRole: (...codes: string[]) => boolean;
  logout: () => Promise<void>;
};

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<Me | null>(null);
  const [loading, setLoading] = useState(true);

  const reload = useCallback(async () => {
    if (!hasSession()) {
      setMe(null);
      setLoading(false);
      return;
    }
    try {
      setMe(await api<Me>("/auth/me"));
    } catch {
      setMe(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    reload();
  }, [reload]);

  const can = useCallback((permission: string) => !!me?.orgPermissions.includes(permission), [me]);
  const hasRole = useCallback((...codes: string[]) => !!me?.bindings.some((b) => codes.includes(b.roleCode)), [me]);

  const logout = useCallback(async () => {
    try {
      await api("/auth/logout", { method: "POST" });
    } catch {}
    clearTokens();
    window.location.href = "/login";
  }, []);

  return <AuthContext.Provider value={{ me, loading, reload, can, hasRole, logout }}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
