import { appConfig } from "@/app/config";
import type { ApiErrorDetail } from "@/types/domain";

export class ApiClientError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly details: unknown;
  public readonly requestId?: string;

  constructor(status: number, error: ApiErrorDetail) {
    super(error.message);
    this.name = "ApiClientError";
    this.status = status;
    this.code = error.code;
    this.details = error.details;
    this.requestId = error.request_id;
  }
}

type TokenProvider = () => Promise<string | null>;
type RefreshHandler = () => Promise<string | null>;

let tokenProvider: TokenProvider | null = null;
let refreshHandler: RefreshHandler | null = null;

export function registerAuthTokenProvider(provider: TokenProvider): void {
  tokenProvider = provider;
}

/** Called after a 401 so the session can be refreshed once before the request is retried. */
export function registerAuthRefreshHandler(handler: RefreshHandler): void {
  refreshHandler = handler;
}

function apiUrl(path: string): string {
  const base = appConfig.VITE_API_BASE_URL.replace(/\/+$/, "");
  return `${base}${path.startsWith("/") ? path : `/${path}`}`;
}

function networkError(): ApiClientError {
  return new ApiClientError(0, {
    code: "NETWORK_ERROR",
    message:
      "Could not reach the SkillForge API. Check the backend URL and your connection, then try again.",
    details: null,
  });
}

async function send(path: string, options: RequestInit, token: string | null): Promise<Response> {
  const headers = new Headers(options.headers);
  const isFormData = typeof FormData !== "undefined" && options.body instanceof FormData;
  if (!isFormData && options.body !== undefined && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  } else {
    headers.delete("Authorization");
  }
  try {
    return await fetch(apiUrl(path), { ...options, headers });
  } catch (cause) {
    if (options.signal?.aborted || (cause instanceof DOMException && cause.name === "AbortError")) {
      throw cause;
    }
    throw networkError();
  }
}

/**
 * Fetch wrapper for the SkillForge API. Attaches the current bearer token and retries once
 * after refreshing the session when the API answers HTTP 401.
 */
export async function apiFetch(path: string, options: RequestInit = {}): Promise<Response> {
  const token = tokenProvider ? await tokenProvider() : null;
  let response = await send(path, options, token);
  if (response.status === 401 && refreshHandler) {
    const refreshed = await refreshHandler();
    if (refreshed) {
      response = await send(path, options, refreshed);
    }
  }
  return response;
}

export function parseApiError(payload: unknown, status: number): ApiErrorDetail {
  const candidate = (payload as { error?: Partial<ApiErrorDetail> } | null)?.error;
  if (candidate && typeof candidate.message === "string") {
    return {
      code: candidate.code ?? "HTTP_ERROR",
      message: candidate.message,
      details: candidate.details ?? null,
      request_id: candidate.request_id,
    };
  }
  const statusMessages: Record<number, string> = {
    400: "The request was not valid.",
    401: "Your session is not valid. Sign in again.",
    403: "You do not have access to this action.",
    404: "The requested item was not found.",
    409: "The request conflicts with existing data.",
    413: "The file is too large.",
    415: "The file type is not supported.",
    422: "Some fields in the request are not valid.",
    429: "Too many requests. Wait a moment and try again.",
    502: "The AI provider could not complete the request.",
    503: "A required backend dependency is not configured or not reachable.",
  };
  return {
    code: status === 0 ? "NETWORK_ERROR" : "HTTP_ERROR",
    message: statusMessages[status] ?? `Request failed with status ${status}.`,
    details: null,
  };
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const response = await apiFetch(path, options);

  if (response.status === 204) {
    return undefined as T;
  }

  const payload = await response.json().catch(() => null);

  if (!response.ok) {
    throw new ApiClientError(response.status, parseApiError(payload, response.status));
  }

  return payload as T;
}
