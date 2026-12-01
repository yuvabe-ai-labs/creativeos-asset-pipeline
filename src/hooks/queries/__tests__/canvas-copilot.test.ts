import { describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { Attachment, ThreadMessage } from "@/lib/journey/thread/schema";

const threadFn = vi.fn();
vi.mock("@/services/canvas-copilot.service", () => ({ canvasCopilotService: { thread: (id: string) => threadFn(id) } }));

import { canvasCopilotKeys, canvasThreadOptions, clearedThread, threadWithMessages, useCanvasThread, withMessage, withPendingCanvasMessage } from "../canvas-copilot";
import { copilotTraceKeys } from "../copilot-traces";

// No DOM in this suite (environment: node), so hooks are exercised through a server render.
const newClient = () => new QueryClient({ defaultOptions: { queries: { retry: false } } });
const render = (client: QueryClient, probe: () => null) =>
  renderToStaticMarkup(createElement(QueryClientProvider, { client }, createElement(probe)));

const message = (over: Partial<ThreadMessage>): ThreadMessage => ({
  id: "m1", role: "assistant", content: "Hi", card: null, attachments: [], suggestions: [], createdAt: "2026-11-27T00:00:00.000Z", ...over,
});
const picture: Attachment = { kind: "image", id: "0b7d7a0e-6a4f-4c0e-9a55-1f1f8f3a2c11", name: "look.png", url: "https://storage.example/look.png" };

describe("canvasCopilotKeys", () => {
  it("keys the thread under the canvas", () => {
    expect(canvasCopilotKeys.all("cv1")).toEqual(["canvas-copilot", "cv1"]);
    expect(canvasCopilotKeys.thread("cv1")).toEqual(["canvas-copilot", "cv1", "thread"]);
    // The turn in flight, found by key from any mount of the panel (review fix).
    expect(canvasCopilotKeys.turn("cv1")).toEqual(["canvas-copilot", "cv1", "turn"]);
  });
});

describe("useCanvasThread", () => {
  it("reads the canvas's thread under its key, and never polls (performance rule 1)", () => {
    const options = canvasThreadOptions("cv1");
    expect(options.queryKey).toEqual(canvasCopilotKeys.thread("cv1"));
    expect(options.staleTime).toBe(30_000);
    expect("refetchInterval" in options).toBe(false);

    const client = newClient();
    const thread = { messages: [message({})], opening: null };
    client.setQueryData(canvasCopilotKeys.thread("cv1"), thread);
    let seen: unknown;
    render(client, () => {
      seen = useCanvasThread("cv1").data;
      return null;
    });
    expect(seen).toBe(thread);
    const query = client.getQueryCache().find({ queryKey: canvasCopilotKeys.thread("cv1") });
    const used = query?.options as { staleTime?: unknown; refetchInterval?: unknown } | undefined;
    expect(used?.staleTime).toBe(30_000);
    expect(used?.refetchInterval).toBeUndefined();
    expect(threadFn).not.toHaveBeenCalled();
  });
});

describe("withPendingCanvasMessage", () => {
  it("shows the person's message at once, with its pictures, after what is there", () => {
    const next = withPendingCanvasMessage({ messages: [message({})], opening: null }, "Add this as a reference", [picture]);
    expect(next.messages).toHaveLength(2);
    expect(next.messages[1]).toMatchObject({ role: "user", content: "Add this as a reference", attachments: [picture], card: null });
  });
  it("keeps the opening line shown while the thread is still empty", () => {
    expect(withPendingCanvasMessage({ messages: [], opening: "I can help here." }, "hi", []).opening).toBe("I can help here.");
  });
});

describe("withMessage", () => {
  it("replaces the message with the same id and leaves the rest", () => {
    const a = message({ id: "a" });
    const b = message({ id: "b", content: "old" });
    const next = withMessage({ messages: [a, b], opening: null }, message({ id: "b", content: "new" }));
    expect(next.messages.map((m) => m.content)).toEqual(["Hi", "new"]);
    expect(next.messages[0]).toBe(a);
  });
});

describe("threadWithMessages", () => {
  it("drops the opening once the thread has messages, as a fresh read would", () => {
    expect(threadWithMessages({ messages: [], opening: "Hello" }, [message({})]).opening).toBeNull();
    expect(threadWithMessages({ messages: [], opening: "Hello" }, []).opening).toBe("Hello");
    expect(threadWithMessages(undefined, [message({})])).toEqual({ messages: [message({})], opening: null });
  });
});

describe("copilotTraceKeys (canvas scope)", () => {
  it("keys a canvas's turns apart from any client's", () => {
    expect(copilotTraceKeys.canvasList("cv1")).toEqual(["copilot-traces", "canvas", "cv1", "list"]);
    expect(copilotTraceKeys.canvasDetail("cv1", "t1")).toEqual(["copilot-traces", "canvas", "cv1", "detail", "t1"]);
    expect(copilotTraceKeys.canvasList("cv1")).not.toEqual(copilotTraceKeys.list("cv1"));
  });
});

// D580: after "Clear chat" the thread empties at once; the opening comes from the re-read that follows.
describe("clearedThread", () => {
  it("empties the messages and keeps no stale opening", () => {
    expect(clearedThread({ messages: [message({})], opening: null })).toEqual({ messages: [], opening: null });
    expect(clearedThread({ messages: [], opening: "Hi." })).toEqual({ messages: [], opening: "Hi." });
    expect(clearedThread(undefined)).toEqual({ messages: [], opening: null });
  });
});
