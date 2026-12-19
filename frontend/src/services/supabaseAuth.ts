import { appConfig } from "@/app/config";

/**
 * Small Supabase Auth REST client.
 *
 * Handles sign up, password sign in, session storage, token refresh, sign out and
 * password recovery. It does not depend on the Supabase JavaScript SDK.
 */

export interface AuthUser {
  id: string;
  email: string | null;
}

export interface AuthSession {
  access_token: string;
  refresh_token: string;
  /** Unix time in seconds. */
  expires_at: number;
  user: AuthUser;
}

export class AuthRequestError extends Error {
  public readonly status: number;
  public readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = "AuthRequestError";
    this.status = status;
    this.code = code;
  }
}

const SESSION_KEY = "skillforge.auth.session.v1";
const REFRESH_MARGIN_SECONDS = 60;

type Listener = (session: AuthSession | null) => void;
const listeners = new Set<Listener>();

function notify(session: AuthSession | null): void {
  for (const listener of listeners) {
    try {
      listener(session);
    } catch {
      // Listener failures must not break auth state changes.
    }
  }
}

export function onAuthChange(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function readStoredSession(): AuthSession | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<AuthSession>;
    if (!parsed.access_token || !parsed.refresh_token || !parsed.user?.id) return null;
    return {
      access_token: parsed.access_token,
      refresh_token: parsed.refresh_token,
      expires_at: Number(parsed.expires_at ?? 0),
      user: { id: String(parsed.user.id), email: parsed.user.email ?? null },
    };
  } catch {
    return null;
  }
}

function writeStoredSession(session: AuthSession | null): void {
  if (typeof window === "undefined") return;
  try {
    if (session) {
      window.localStorage.setItem(SESSION_KEY, JSON.stringify(session));
    } else {
      window.localStorage.removeItem(SESSION_KEY);
    }
  } catch {
    // Browser storage is blocked; the session still lives in memory for this page visit.
  }
}

const memory: { session: AuthSession | null } = { session: readStoredSession() };

function setSession(session: AuthSession | null): void {
  memory.session = session;
  writeStoredSession(session);
  notify(session);
}

function authBase(): string {
  return `${appConfig.VITE_SUPABASE_URL.replace(/\/+$/, "")}/auth/v1`;
}

function translateAuthError(status: number, payload: unknown, fallback: string): string {
  const raw =
    (payload as { error_description?: string; msg?: string; message?: string; error?: string } | null) ?? {};
  const message = raw.error_description || raw.msg || raw.message || raw.error || fallback;
  const lower = message.toLowerCase();
  if (lower.includes("invalid login credentials")) return "The email or password is not correct.";
  if (lower.includes("email not confirmed")) return "Confirm your email address before you sign in.";
  if (lower.includes("user already registered") || lower.includes("already been registered")) {
    return "An account with this email already exists. Sign in instead.";
  }
  if (lower.includes("password should be")) return "Use a password with at least 6 characters.";
  if (lower.includes("unable to validate email") || lower.includes("invalid email")) {
    return "Enter a valid email address.";
  }
  if (lower.includes("rate limit") || status === 429) {
    return "Too many attempts. Wait a minute and try again.";
  }
  if (status === 0) {
    return "Could not reach Supabase Auth. Check your connection and VITE_SUPABASE_URL.";
  }
  return message || "The authentication request failed.";
}

async function authPost<T>(path: string, body: unknown, accessToken?: string): Promise<T> {
  if (!appConfig.isAuthConfigured) {
    throw new AuthRequestError(0, "NOT_CONFIGURED", "Supabase Auth is not configured.");
  }
  let response: Response;
  try {
    response = await fetch(`${authBase()}${path}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: appConfig.VITE_SUPABASE_ANON_KEY,
        ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      },
      body: JSON.stringify(body),
    });
  } catch {
    throw new AuthRequestError(
      0,
      "NETWORK_ERROR",
      "Could not reach Supabase Auth. Check your connection and VITE_SUPABASE_URL.",
    );
  }
  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    throw new AuthRequestError(
      response.status,
      "AUTH_ERROR",
      translateAuthError(response.status, payload, `Request failed with status ${response.status}.`),
    );
  }
  return payload as T;
}

interface TokenResponse {
  access_token: string;
  refresh_token: string;
  expires_in?: number;
  user?: { id: string; email?: string | null };
}

function toSession(data: TokenResponse): AuthSession {
  const expiresIn = Number(data.expires_in ?? 3600);
  return {
    access_token: data.access_token,
    refresh_token: data.refresh_token,
    expires_at: Math.floor(Date.now() / 1000) + expiresIn,
    user: { id: data.user?.id ?? "", email: data.user?.email ?? null },
  };
}

export async function signInWithPassword(email: string, password: string): Promise<AuthSession> {
  const data = await authPost<TokenResponse>("/token?grant_type=password", { email, password });
  if (!data.access_token || !data.refresh_token) {
    throw new AuthRequestError(400, "AUTH_ERROR", "The sign-in response did not include a session.");
  }
  const session = toSession(data);
  setSession(session);
  return session;
}

export interface SignUpResult {
  session: AuthSession | null;
  needsEmailConfirmation: boolean;
  message: string;
}

export async function signUpWithPassword(
  email: string,
  password: string,
  fullName: string,
): Promise<SignUpResult> {
  const data = await authPost<Partial<TokenResponse> & { user?: { id: string; email?: string } }>("/signup", {
    email,
    password,
    data: { full_name: fullName },
  });
  if (data.access_token && data.refresh_token) {
    const session = toSession({ ...(data as TokenResponse) });
    setSession(session);
    return { session, needsEmailConfirmation: false, message: "Account created." };
  }
  return {
    session: null,
    needsEmailConfirmation: true,
    message: "Check your email to confirm your account, then sign in.",
  };
}

let refreshPromise: Promise<AuthSession | null> | null = null;

/** Refresh the session with the stored refresh token. Calls are de-duplicated. */
export async function refreshSession(): Promise<AuthSession | null> {
  const current = memory.session;
  if (!current) return null;
  if (!appConfig.isAuthConfigured) return null;
  if (!refreshPromise) {
    refreshPromise = (async () => {
      try {
        const data = await authPost<TokenResponse>("/token?grant_type=refresh_token", {
          refresh_token: current.refresh_token,
        });
        if (!data.access_token || !data.refresh_token) return null;
        const session = toSession({
          ...data,
          user: data.user ?? current.user,
        });
        setSession(session);
        return session;
      } catch {
        setSession(null);
        return null;
      } finally {
        refreshPromise = null;
      }
    })();
  }
  return refreshPromise;
}

export function getStoredSession(): AuthSession | null {
  return memory.session;
}

/** Returns a session with a valid access token, refreshing it when close to expiry. */
export async function getValidSession(): Promise<AuthSession | null> {
  const session = memory.session ?? readStoredSession();
  if (!session) return null;
  if (!memory.session) memory.session = session;
  const now = Math.floor(Date.now() / 1000);
  if (session.expires_at - REFRESH_MARGIN_SECONDS > now) {
    return session;
  }
  return refreshSession();
}

export async function getAccessToken(): Promise<string | null> {
  const session = await getValidSession();
  return session?.access_token ?? null;
}

export async function signOut(): Promise<void> {
  const current = memory.session;
  if (current && appConfig.isAuthConfigured) {
    try {
      await authPost("/logout", {}, current.access_token);
    } catch {
      // The local session is cleared even when the server cannot be reached.
    }
  }
  setSession(null);
}

export async function requestPasswordReset(email: string): Promise<string> {
  const redirectTo =
    typeof window !== "undefined" ? `${window.location.origin}/reset-password` : undefined;
  await authPost("/recover", { email, ...(redirectTo ? { redirect_to: redirectTo } : {}) });
  return "If an account exists for this email, a recovery link has been sent. Check your inbox.";
}

/** Applies a Supabase recovery token from the URL fragment, then removes it from browser history. */
export async function completePasswordReset(password: string): Promise<void> {
  if (!appConfig.isAuthConfigured) {
    throw new AuthRequestError(0, "NOT_CONFIGURED", "Supabase Auth is not configured.");
  }
  if (typeof window === "undefined") {
    throw new AuthRequestError(0, "RECOVERY_TOKEN_MISSING", "Open the recovery link in a browser to set a new password.");
  }
  const params = new URLSearchParams(window.location.hash.replace(/^#/, ""));
  const accessToken = params.get("access_token");
  const recoveryType = params.get("type");
  if (!accessToken || recoveryType !== "recovery") {
    throw new AuthRequestError(400, "RECOVERY_TOKEN_INVALID", "This recovery link is missing or expired. Request a new password reset email.");
  }

  let response: Response;
  try {
    response = await fetch(`${authBase()}/user`, {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        apikey: appConfig.VITE_SUPABASE_ANON_KEY,
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({ password }),
    });
  } catch {
    throw new AuthRequestError(0, "NETWORK_ERROR", "Could not reach Supabase Auth to update the password.");
  }
  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    throw new AuthRequestError(response.status, "AUTH_ERROR", translateAuthError(response.status, payload, "The password could not be updated."));
  }
  window.history.replaceState(window.history.state, "", `${window.location.pathname}${window.location.search}`);
}

/** Tests use this to reset the in-memory session between cases. */
export function resetAuthStateForTests(): void {
  memory.session = null;
  refreshPromise = null;
  if (typeof window !== "undefined") {
    try {
      window.localStorage.removeItem(SESSION_KEY);
    } catch {
      // ignore
    }
  }
  notify(null);
}

export { SESSION_KEY as AUTH_SESSION_STORAGE_KEY };
