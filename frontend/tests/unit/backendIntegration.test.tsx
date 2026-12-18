import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { AppProviders } from "@/app/providers";
import { appConfig } from "@/app/config";
import {
  apiRequest,
  registerAuthRefreshHandler,
  registerAuthTokenProvider,
} from "@/services/apiClient";
import {
  AUTH_SESSION_STORAGE_KEY,
  getStoredSession,
  getValidSession,
  resetAuthStateForTests,
  signInWithPassword,
  signOut,
} from "@/services/supabaseAuth";
import { RemoteLibraryPage } from "@/features/library/RemoteLibraryPage";
import type { DocumentItem } from "@/types/domain";

const apiMocks = vi.hoisted(() => ({
  listSubjects: vi.fn(),
  createSubject: vi.fn(),
  updateSubject: vi.fn(),
  deleteSubject: vi.fn(),
  listDocuments: vi.fn(),
  uploadDocument: vi.fn(),
  getDocumentStatus: vi.fn(),
  reprocessDocument: vi.fn(),
  deleteDocument: vi.fn(),
  fetchDocumentBytes: vi.fn(),
}));

vi.mock("@/services/backendApi", () => apiMocks);

vi.mock("pdfjs-dist", () => ({
  GlobalWorkerOptions: { workerSrc: "" },
  getDocument: vi.fn(),
}));

vi.mock("pdfjs-dist/build/pdf.worker.min.mjs?url", () => ({
  default: "pdf-worker.js",
}));

const originalConfig = { ...appConfig };

function enableAuthConfig() {
  Object.assign(appConfig, {
    VITE_SUPABASE_URL: "https://demo.supabase.co",
    VITE_SUPABASE_ANON_KEY: "anon-key",
    isAuthConfigured: true,
    isBackendConfigured: true,
  });
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

afterEach(() => {
  Object.assign(appConfig, originalConfig);
  registerAuthTokenProvider(async () => null);
  registerAuthRefreshHandler(async () => null);
  resetAuthStateForTests();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("API client auth handling", () => {
  it("attaches the bearer token and retries once after a 401 refresh", async () => {
    enableAuthConfig();
    let token = "expired-token";
    let refreshCalls = 0;
    registerAuthTokenProvider(async () => token);
    registerAuthRefreshHandler(async () => {
      refreshCalls += 1;
      token = "fresh-token";
      return token;
    });
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      const auth = new Headers(init?.headers).get("Authorization");
      if (auth === "Bearer fresh-token") {
        return jsonResponse({ items: [1] });
      }
      return jsonResponse({ error: { code: "UNAUTHORIZED", message: "Expired", details: null } }, 401);
    });
    vi.stubGlobal("fetch", fetchMock);

    const result = await apiRequest<{ items: number[] }>("/documents");

    expect(result.items).toEqual([1]);
    expect(refreshCalls).toBe(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const secondHeaders = new Headers(fetchMock.mock.calls[1][1]?.headers);
    expect(secondHeaders.get("Authorization")).toBe("Bearer fresh-token");
  });

  it("turns a network failure into a clear error", async () => {
    enableAuthConfig();
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
    await expect(apiRequest("/documents")).rejects.toMatchObject({
      status: 0,
      code: "NETWORK_ERROR",
    });
  });
});

describe("Supabase Auth session handling", () => {
  beforeEach(() => {
    enableAuthConfig();
    resetAuthStateForTests();
  });

  it("stores the session on sign in, refreshes it before expiry, and clears it on sign out", async () => {
    let refreshToken = "refresh-1";
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (url.includes("grant_type=password")) {
        return jsonResponse({
          access_token: "access-1",
          refresh_token: "refresh-1",
          // Expires inside the 60 s refresh margin so getValidSession refreshes it.
          expires_in: 10,
          user: { id: "user-1", email: "ada@example.com" },
        });
      }
      if (url.includes("grant_type=refresh_token")) {
        const body = JSON.parse(String(init?.body ?? "{}")) as { refresh_token?: string };
        expect(body.refresh_token).toBe(refreshToken);
        refreshToken = "refresh-2";
        return jsonResponse({
          access_token: "access-2",
          refresh_token: "refresh-2",
          expires_in: 3600,
          user: { id: "user-1", email: "ada@example.com" },
        });
      }
      if (url.endsWith("/logout")) {
        return jsonResponse({});
      }
      return jsonResponse({}, 404);
    });
    vi.stubGlobal("fetch", fetchMock);

    const session = await signInWithPassword("ada@example.com", "correct-horse");
    expect(session.user).toEqual({ id: "user-1", email: "ada@example.com" });
    expect(window.localStorage.getItem(AUTH_SESSION_STORAGE_KEY)).toContain("access-1");

    const refreshed = await getValidSession();
    expect(refreshed?.access_token).toBe("access-2");
    expect(refreshed?.refresh_token).toBe("refresh-2");
    expect(window.localStorage.getItem(AUTH_SESSION_STORAGE_KEY)).toContain("access-2");

    await signOut();
    expect(getStoredSession()).toBeNull();
    expect(window.localStorage.getItem(AUTH_SESSION_STORAGE_KEY)).toBeNull();
  });

  it("reports invalid login credentials in plain language", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        jsonResponse({ error_description: "Invalid login credentials" }, 400),
      ),
    );
    await expect(signInWithPassword("ada@example.com", "wrong-password")).rejects.toThrow(
      "The email or password is not correct.",
    );
  });
});

describe("Remote Library upload and processing workflow", () => {
  const subject = {
    id: "subject-1",
    name: "Operating Systems",
    description: null,
    color_hex: "#2DD4BF",
    target_exam_date: null,
    document_count: 0,
    topic_count: 0,
    average_mastery_score: null,
    created_at: "2026-12-16T09:00:00Z",
  };

  const pendingDocument = {
    id: "doc-1",
    subject_id: "subject-1",
    title: "lecture-4",
    original_filename: "lecture-4.pdf",
    file_type: "pdf" as const,
    file_size_bytes: 1024,
    page_count: null,
    processing_status: "pending" as const,
    ocr_used: false,
    summary_markdown: null,
    error_message: null,
    created_at: "2026-12-16T09:10:00Z",
  };

  const completedDocument = {
    ...pendingDocument,
    page_count: 12,
    processing_status: "completed" as const,
  };

  beforeEach(() => {
    for (const mock of Object.values(apiMocks)) mock.mockReset();
    apiMocks.listSubjects.mockResolvedValue([subject]);
    apiMocks.listDocuments.mockResolvedValue([]);
  });

  it("uploads a file, shows real status percent, and enables open/preview when done", async () => {
    const user = userEvent.setup();
    let releaseUpload: ((value: unknown) => void) | null = null;
    apiMocks.uploadDocument.mockImplementation(
      () =>
        new Promise((resolve) => {
          releaseUpload = resolve;
        }),
    );

    let documents: DocumentItem[] = [];
    apiMocks.listDocuments.mockImplementation(async () => documents);
    let statusCalls = 0;
    apiMocks.getDocumentStatus.mockImplementation(async () => {
      statusCalls += 1;
      if (statusCalls === 1) {
        documents = [pendingDocument];
        return {
          document_id: "doc-1",
          processing_status: "processing",
          ocr_used: false,
          page_count: null,
          current_step: "extracting_text",
          progress_percent: 42,
          attempt_count: 1,
          error_message: null,
        };
      }
      documents = [completedDocument];
      return {
        document_id: "doc-1",
        processing_status: "completed",
        ocr_used: false,
        page_count: 12,
        current_step: "completed",
        progress_percent: 100,
        attempt_count: 1,
        error_message: null,
      };
    });

    render(
      <AppProviders>
        <MemoryRouter initialEntries={["/library"]}>
          <RemoteLibraryPage />
        </MemoryRouter>
      </AppProviders>,
    );

    expect((await screen.findAllByText("Operating Systems")).length).toBeGreaterThan(0);

    const file = new File(["%PDF-1.4 test"], "lecture-4.pdf", { type: "application/pdf" });
    await user.upload(screen.getByLabelText("Select study material file"), file);
    expect(await screen.findByText(/ready to upload/)).toBeInTheDocument();

    const uploadButton = screen.getByRole("button", { name: "Upload and process" });
    await user.click(uploadButton);

    await waitFor(() => expect(apiMocks.uploadDocument).toHaveBeenCalledTimes(1));
    const uploadArg = apiMocks.uploadDocument.mock.calls[0][0] as {
      file: File;
      subjectId: string;
    };
    expect(uploadArg.subjectId).toBe("subject-1");
    expect(uploadArg.file.name).toBe("lecture-4.pdf");
    expect(screen.getByRole("button", { name: /Uploading/ })).toBeDisabled();

    documents = [pendingDocument];
    releaseUpload!({
      document: pendingDocument,
      job: {
        id: "job-1",
        document_id: "doc-1",
        status: "pending",
        current_step: "queued",
        progress_percent: 0,
        attempt_count: 0,
      },
    });

    // First poll reports real worker progress.
    await waitFor(
      () => {
        const progress = screen.getAllByRole("progressbar", { name: "Processing progress" })[0];
        expect(progress).toHaveAttribute("aria-valuenow", "42");
      },
      { timeout: 4000 },
    );
    expect(screen.getAllByText(/Extracting text/).length).toBeGreaterThan(0);

    // Second poll (2.5 s interval) completes processing; the list refreshes.
    await waitFor(
      () => expect(screen.getByRole("button", { name: "Preview lecture-4.pdf" })).toBeInTheDocument(),
      { timeout: 6000 },
    );
    expect(screen.getByRole("link", { name: "Open lecture-4.pdf in Learning Studio" })).toHaveAttribute(
      "href",
      "/studio?doc=doc-1",
    );
    expect(screen.getAllByText("Ready").length).toBeGreaterThan(0);
  }, 15000);

  it("shows the real upload error and lets the user retry", async () => {
    const user = userEvent.setup();
    apiMocks.uploadDocument.mockRejectedValueOnce(
      Object.assign(new Error("This exact file is already uploaded in this subject."), {
        status: 409,
        code: "DUPLICATE_DOCUMENT",
      }),
    );
    apiMocks.uploadDocument.mockResolvedValueOnce({
      document: pendingDocument,
      job: {
        id: "job-1",
        document_id: "doc-1",
        status: "pending",
        current_step: "queued",
        progress_percent: 0,
        attempt_count: 0,
      },
    });

    render(
      <AppProviders>
        <MemoryRouter initialEntries={["/library"]}>
          <RemoteLibraryPage />
        </MemoryRouter>
      </AppProviders>,
    );
    await screen.findAllByText("Operating Systems");

    const file = new File(["%PDF-1.4 test"], "lecture-4.pdf", { type: "application/pdf" });
    await user.upload(screen.getByLabelText("Select study material file"), file);
    await user.click(screen.getByRole("button", { name: "Upload and process" }));

    expect(
      await screen.findByText("This exact file is already uploaded in this subject.", {
        selector: "[role='alert']",
      }),
    ).toBeInTheDocument();
    const retryButton = screen.getByRole("button", { name: "Retry upload" });
    await user.click(retryButton);
    await waitFor(() => expect(apiMocks.uploadDocument).toHaveBeenCalledTimes(2));
  });
});
