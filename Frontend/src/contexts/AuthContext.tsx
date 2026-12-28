import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  authApi,
  getStoredToken,
  registerUnauthorizedHandler,
  setStoredToken,
} from "@/lib/api";
import type { UserProfile } from "@/types/api";

interface AuthContextValue {
  user: UserProfile | null;
  token: string | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (payload: { email: string; password: string; name?: string }) => Promise<void>;
  acceptToken: (token: string) => Promise<void>;
  refreshProfile: () => Promise<UserProfile | null>;
  logout: () => void;
  logoutAll: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const queryClient = useQueryClient();
  const [token, setToken] = useState<string | null>(() => getStoredToken());
  const [user, setUser] = useState<UserProfile | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(() => Boolean(getStoredToken()));

  const clearSession = useCallback(() => {
    setStoredToken(null);
    setToken(null);
    setUser(null);
    queryClient.clear();
  }, [queryClient]);

  useEffect(() => {
    registerUnauthorizedHandler(() => {
      clearSession();
    });
    return () => registerUnauthorizedHandler(null);
  }, [clearSession]);

  const refreshProfile = useCallback(async (): Promise<UserProfile | null> => {
    const activeToken = getStoredToken();
    if (!activeToken) {
      setUser(null);
      setIsLoading(false);
      return null;
    }
    try {
      const res = await authApi.me();
      setUser(res.data);
      setToken(activeToken);
      return res.data;
    } catch {
      return null;
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (getStoredToken()) {
      void refreshProfile();
    } else {
      setIsLoading(false);
    }
  }, [refreshProfile]);

  const acceptToken = useCallback(
    async (nextToken: string) => {
      setStoredToken(nextToken);
      setToken(nextToken);
      setIsLoading(true);
      const profile = await refreshProfile();
      if (!profile) {
        clearSession();
        throw new Error("Could not load your account profile.");
      }
    },
    [clearSession, refreshProfile],
  );

  const login = useCallback(
    async (email: string, password: string) => {
      const res = await authApi.login({ email, password });
      await acceptToken(res.token);
    },
    [acceptToken],
  );

  const register = useCallback(
    async (payload: { email: string; password: string; name?: string }) => {
      const res = await authApi.register(payload);
      await acceptToken(res.token);
    },
    [acceptToken],
  );

  const logout = useCallback(() => {
    clearSession();
  }, [clearSession]);

  const logoutAll = useCallback(async () => {
    await authApi.logoutAll();
    clearSession();
  }, [clearSession]);

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        isLoading,
        isAuthenticated: Boolean(user && token),
        login,
        register,
        acceptToken,
        refreshProfile,
        logout,
        logoutAll,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
