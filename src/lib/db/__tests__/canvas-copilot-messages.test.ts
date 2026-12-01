import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const ops: Array<[string, unknown[]]> = [];
let result: { data?: unknown; error?: unknown } = { data: [], error: null };
let insertResult: { error: unknown } = { error: null };
vi.mock("@/lib/supabase/server", () => ({
  createServerSupabase: () => ({
    from(table: string) {
      ops.push(["from", [table]]);
      const b: Record<string, unknown> = {};
      for (const m of ["select", "eq", "is", "order", "limit", "update", "delete"]) b[m] = (...a: unknown[]) => { ops.push([m, a]); return b; };
      b.insert = (...a: unknown[]) => { ops.push(["insert", a]); return Promise.resolve(insertResult); };
      b.maybeSingle = async () => result;
      (b as { then: unknown }).then = (resolve: (v: unknown) => unknown) => resolve(result);
      return b;
    },
  }),
}));

import {
  clearCanvasMessages, getCanvasMessage, insertCanvasMessages, insertCanvasOpeningIfEmpty, listCanvasMessages, setCanvasMessageCard,
} from "../canvas-copilot-messages";

const eqs = () => ops.filter(([m]) => m === "eq").map(([, a]) => a);

beforeEach(() => {
  ops.length = 0;
  result = { data: [], error: null };
  insertResult = { error: null };
});

describe("canvas thread rows", () => {
  it("lists one canvas's thread only", async () => {
    await listCanvasMessages("cv1");
    expect(eqs()).toEqual([["thread", "canvas"], ["canvas_id", "cv1"]]);
  });

  it("reads which row is the stored opening, so the view need not guess by position", async () => {
    result = { data: [
      { id: "m2", role: "assistant", content: "A reply", card: null, attachments: [], suggestions: [], created_at: "t2", is_opening: false },
      { id: "m1", role: "assistant", content: "Hi", card: null, attachments: [], suggestions: [], created_at: "t1", is_opening: true },
    ], error: null };
    const messages = await listCanvasMessages("cv1");
    expect(ops.find(([m]) => m === "select")![1][0]).toContain("is_opening");
    expect(messages.map((m) => m.opening)).toEqual([true, undefined]);
  });

  it("writes thread and canvas_id on every row", async () => {
    await insertCanvasMessages("c1", "cv1", "u1", [{ role: "user", content: "a" }, { role: "assistant", content: "b" }]);
    const rows = ops.find(([m]) => m === "insert")![1][0] as Record<string, unknown>[];
    expect(rows.map((r) => [r.thread, r.canvas_id, r.client_id])).toEqual([["canvas", "cv1", "c1"], ["canvas", "cv1", "c1"]]);
    expect(rows.map((r) => r.created_by)).toEqual(["u1", null]);
  });

  // The turn stores its reply (with an id, for the trace) and the change card (without one) in one
  // insert. A bulk insert fills a key one row lacks with NULL unless told to use the column's default,
  // so the card got id NULL and the whole insert failed ("turn could not finish").
  it("lets a row without an id take the column's default in a mixed insert", async () => {
    await insertCanvasMessages("c1", "cv1", "u1", [{ id: "r1", role: "assistant", content: "Done." }, { role: "assistant", content: "" }]);
    expect(ops.find(([m]) => m === "insert")![1][1]).toEqual({ defaultToNull: false });
  });

  it("stores the opening only when empty, scoped to the canvas", async () => {
    expect(await insertCanvasOpeningIfEmpty("c1", "cv1", "hi")).toBe(true);
    expect(eqs()).toEqual([["thread", "canvas"], ["canvas_id", "cv1"]]);
    const row = ops.find(([m]) => m === "insert")![1][0] as Record<string, unknown>;
    expect(row).toMatchObject({ thread: "canvas", canvas_id: "cv1", is_opening: true });
  });

  it("returns false when a message exists or a race loses", async () => {
    result = { data: [{ id: "x" }], error: null };
    expect(await insertCanvasOpeningIfEmpty("c1", "cv1", "hi")).toBe(false);
    result = { data: [], error: null };
    insertResult = { error: { code: "23505" } };
    expect(await insertCanvasOpeningIfEmpty("c1", "cv1", "hi")).toBe(false);
  });

  // D580: a cleared message is kept for evals, but nothing on the canvas side reads or changes it again.
  it("never reads, finds or changes a cleared message", async () => {
    await listCanvasMessages("cv1");
    await getCanvasMessage("cv1", "m1");
    await setCanvasMessageCard("cv1", "m1", {} as never);
    expect(ops.filter(([m]) => m === "is").map(([, a]) => a)).toEqual([["cleared_at", null], ["cleared_at", null], ["cleared_at", null]]);
  });

  it("counts only uncleared messages when deciding the thread is empty", async () => {
    await insertCanvasOpeningIfEmpty("c1", "cv1", "hi");
    expect(ops).toContainEqual(["is", ["cleared_at", null]]);
  });

  it("clears by marking, scoped to the canvas, and never deletes", async () => {
    await clearCanvasMessages("cv1");
    const marked = ops.find(([m]) => m === "update")![1][0] as { cleared_at: string };
    expect(Number.isNaN(Date.parse(marked.cleared_at))).toBe(false);
    expect(eqs()).toEqual([["thread", "canvas"], ["canvas_id", "cv1"]]);
    expect(ops).toContainEqual(["is", ["cleared_at", null]]);
    expect(ops.map(([m]) => m)).not.toContain("delete");
  });

  it("throws when the clear fails, so a failure never reads as cleared", async () => {
    result = { data: null, error: { message: "boom" } };
    await expect(clearCanvasMessages("cv1")).rejects.toEqual({ message: "boom" });
  });

  it("reads and updates one message within its canvas", async () => {
    await getCanvasMessage("cv1", "m1");
    expect(eqs()).toEqual([["id", "m1"], ["canvas_id", "cv1"], ["thread", "canvas"]]);
    ops.length = 0;
    await setCanvasMessageCard("cv1", "m1", { kind: "brands", status: "pending", focus: null, jobId: null, brands: [] } as never);
    expect(eqs()).toEqual([["id", "m1"], ["canvas_id", "cv1"], ["thread", "canvas"]]);
  });
});
