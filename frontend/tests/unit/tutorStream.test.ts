import { afterEach, describe, expect, it, vi } from "vitest";
import { streamTutorMessage } from "@/services/backendApi";
import { registerAuthTokenProvider } from "@/services/apiClient";

afterEach(() => {
  registerAuthTokenProvider(async () => null);
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("tutor SSE client", () => {
  it("decodes split SSE frames, streams text, and returns the persisted turn", async () => {
    const frames = [
      'event: start\ndata: {"session_id":"s1"}\n\n',
      'event: delta\ndata: {"text":"Hello "}\n\n',
      'event: delta\ndata: {"text":"learner."}\n\n',
      'event: complete\ndata: {"session":{"id":"s1"},"student_message":{"id":"m1","role":"student"},"tutor_message":{"id":"m2","role":"tutor","content":"Hello learner."}}\n\n',
    ].join("");
    const encoder = new TextEncoder();
    const response = new Response(new ReadableStream<Uint8Array>({
      start(controller) {
        for (let index = 0; index < frames.length; index += 7) {
          controller.enqueue(encoder.encode(frames.slice(index, index + 7)));
        }
        controller.close();
      },
    }), { headers: { "Content-Type": "text/event-stream" } });
    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
      expect(input).toBeTruthy();
      expect(init?.signal).toBeDefined();
      return Promise.resolve(response);
    });
    vi.stubGlobal("fetch", fetchMock);
    registerAuthTokenProvider(async () => "session-token");
    const onStart = vi.fn();
    const deltas: string[] = [];

    const result = await streamTutorMessage("s1", "What is paging?", {
      signal: new AbortController().signal,
      callbacks: { onStart, onDelta: (text) => deltas.push(text) },
    });

    expect(onStart).toHaveBeenCalledOnce();
    expect(deltas.join("")).toBe("Hello learner.");
    expect(result.tutor_message.content).toBe("Hello learner.");
    expect(new Headers(fetchMock.mock.calls[0]?.[1]?.headers).get("Authorization")).toBe("Bearer session-token");
  });

  it("propagates request cancellation to the fetch signal", async () => {
    const fetchMock = vi.fn((_input: RequestInfo | URL, init?: RequestInit) => new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")), { once: true });
    }));
    vi.stubGlobal("fetch", fetchMock);
    const controller = new AbortController();
    const request = streamTutorMessage("s1", "Explain", { signal: controller.signal });
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledOnce());
    controller.abort();
    await expect(request).rejects.toMatchObject({ name: "AbortError" });
    expect(fetchMock.mock.calls[0]?.[1]?.signal?.aborted).toBe(true);
  });

  it("surfaces provider error events and rejects streams without a complete persisted turn", async () => {
    const encoder = new TextEncoder();
    const errorResponse = new Response(new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(encoder.encode('event: error\ndata: {"message":"Provider unavailable."}\n\n'));
        controller.close();
      },
    }), { headers: { "Content-Type": "text/event-stream" } });
    const fetchMock = vi.fn().mockResolvedValue(errorResponse);
    vi.stubGlobal("fetch", fetchMock);

    await expect(streamTutorMessage("s1", "Explain", { signal: new AbortController().signal }))
      .rejects.toThrow("Provider unavailable.");

    const incompleteResponse = new Response(new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(encoder.encode('event: delta\ndata: {"text":"partial"}\n\n'));
        controller.close();
      },
    }), { headers: { "Content-Type": "text/event-stream" } });
    fetchMock.mockResolvedValueOnce(incompleteResponse);

    await expect(streamTutorMessage("s1", "Explain", { signal: new AbortController().signal }))
      .rejects.toThrow("The tutor stream ended before a complete response was saved.");
  });

  it("uses the JSON message route when the server does not provide the SSE endpoint", async () => {
    const savedTurn = {
      session: { id: "s1" },
      student_message: { id: "m1", role: "student", content: "Explain" },
      tutor_message: { id: "m2", role: "tutor", content: "A persisted answer." },
    };
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ detail: "Not Found" }), { status: 404 }))
      .mockResolvedValueOnce(new Response(JSON.stringify(savedTurn), {
        headers: { "Content-Type": "application/json" },
      }));
    vi.stubGlobal("fetch", fetchMock);
    const deltas: string[] = [];

    const result = await streamTutorMessage("s1", "Explain", {
      signal: new AbortController().signal,
      callbacks: { onDelta: (text) => deltas.push(text) },
    });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(String(fetchMock.mock.calls[1]?.[0])).toContain("/tutor/sessions/s1/messages");
    expect(deltas.join("" )).toBe("A persisted answer.");
    expect(result.tutor_message).toMatchObject(savedTurn.tutor_message);
  });
});
