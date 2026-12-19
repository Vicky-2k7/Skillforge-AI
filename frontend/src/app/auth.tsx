import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Navigate, Outlet, useLocation } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { appConfig } from "@/app/config";
import {
  registerAuthRefreshHandler,
  registerAuthTokenProvider,
} from "@/services/apiClient";
import {
  getAccessToken,
  getStoredSession,
  getValidSession,
  onAuthChange,
  refreshSession,
  completePasswordReset as completePasswordResetRequest,
  requestPasswordReset as requestResetRequest,
  signInWithPassword,
  signOut as signOutRequest,
  signUpWithPassword,
  type AuthSession,
  type SignUpResult,
} from "@/services/supabaseAuth";

export type AuthStatus = "disabled" | "loading" | "authenticated" | "anonymous";

interface AuthContextValue {
  status: AuthStatus;
  session: AuthSession | null;
  signIn: (email: string, password: string) => Promise<AuthSession>;
  signUp: (email: string, password: string, fullName: string) => Promise<SignUpResult>;
  signOut: () => Promise<void>;
  requestPasswordReset: (email: string) => Promise<string>;
  completePasswordReset: (password: string) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

// In remote mode every API request needs the bearer token, and a 401 tries one token refresh.
if (appConfig.isAuthConfigured) {
  registerAuthTokenProvider(getAccessToken);
  registerAuthRefreshHandler(async () => {
    const session = await refreshSession();
    return session?.access_token ?? null;
  });
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<AuthStatus>(() => {
    if (!appConfig.isAuthConfigured) return "disabled";
    return getStoredSession() ? "authenticated" : "loading";
  });
  const [session, setSession] = useState<AuthSession | null>(() =>
    appConfig.isAuthConfigured ? getStoredSession() : null,
  );
  const previousUserId = useRef(session?.user.id ?? null);

  useEffect(() => {
    const nextUserId = session?.user.id ?? null;
    if (previousUserId.current !== nextUserId) {
      previousUserId.current = nextUserId;
      // Remote query data belongs to the signed-in account. Do not let it survive logout or account switching.
      queryClient.clear();
    }
  }, [queryClient, session?.user.id]);

  useEffect(() => {
    if (!appConfig.isAuthConfigured) return;
    let active = true;
    const unsubscribe = onAuthChange((next) => {
      if (!active) return;
      setSession(next);
      setStatus(next ? "authenticated" : "anonymous");
    });

    void getValidSession().then((valid) => {
      if (!active) return;
      setSession(valid);
      setStatus(valid ? "authenticated" : "anonymous");
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  const signIn = useCallback(async (email: string, password: string) => {
    const next = await signInWithPassword(email, password);
    setSession(next);
    setStatus("authenticated");
    return next;
  }, []);

  const signUp = useCallback(
    async (email: string, password: string, fullName: string) => {
      const result = await signUpWithPassword(email, password, fullName);
      if (result.session) {
        setSession(result.session);
        setStatus("authenticated");
      }
      return result;
    },
    [],
  );

  const signOut = useCallback(async () => {
    await signOutRequest();
    queryClient.clear();
    setSession(null);
    setStatus("anonymous");
  }, [queryClient]);

  const requestPasswordReset = useCallback(async (email: string) => {
    return requestResetRequest(email);
  }, []);

  const completePasswordReset = useCallback(async (password: string) => {
    await completePasswordResetRequest(password);
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({ status, session, signIn, signUp, signOut, requestPasswordReset, completePasswordReset }),
    [status, session, signIn, signUp, signOut, requestPasswordReset, completePasswordReset],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used inside AuthProvider.");
  }
  return context;
}

function SessionCheckScreen() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-canvas px-4">
      <div
        role="status"
        className="flex items-center gap-3 rounded-xl border border-border bg-surface px-5 py-3.5 text-sm text-foreground-secondary shadow-panel"
      >
        <span
          aria-hidden="true"
          className="h-4 w-4 animate-spin rounded-full border-2 border-border-strong border-t-primary"
        />
        Checking your session…
      </div>
    </div>
  );
}

/** Blocks workspace pages until a Supabase session exists (remote mode only). */
export function RequireAuth() {
  const { status } = useAuth();
  const location = useLocation();

  if (status === "disabled") return <Outlet />;
  if (status === "loading") return <SessionCheckScreen />;
  if (status === "anonymous") {
    return <Navigate to="/login" replace state={{ from: location }} />;
  }
  return <Outlet />;
}

/** Keeps signed-in users away from login/register pages (remote mode only). */
export function GuestOnly() {
  const { status } = useAuth();

  if (status === "disabled") return <Outlet />;
  if (status === "loading") return <SessionCheckScreen />;
  if (status === "authenticated") return <Navigate to="/dashboard" replace />;
  return <Outlet />;
}
