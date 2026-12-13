import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const ops: Array<[string, unknown[]]> = [];
const eqs = () => ops.filter(([m]) => m === "eq").map(([, a]) => a);
let result: { data?: unknown; error?: unknown; count?: number | null } = { data: null, error: null, count: 0 };
vi.mock("@/lib/supabase/server", () => ({
  createServerSupabase: () => ({
    from(table: string) {
      ops.push(["from", [table]]);
      const builder: Record<string, unknown> = {};
      for (const m of ["delete", "lt", "select", "eq", "gte", "order", "limit", "insert"]) builder[m] = (...args: unknown[]) => { ops.push([m, args]); return builder; };
      builder.maybeSingle = async () => result;
      (builder as { then: unknown }).then = (resolve: (v: unknown) => unknown) => resolve(result);
      return builder;
    },
  }),
}));

import { deleteTurnTracesBefore, getTurnTrace, insertTurnTrace, listTurnLines } from "../copilot-traces";

describe("deleteTurnTracesBefore", () => {
  it("deletes traces created before the cutoff and reports how many", async () => {
    result = { data: null, error: null, count: 7 };
    expect(await deleteTurnTracesBefore("2026-10-20T00:00:00.000Z")).toBe(7);
    expect(ops).toEqual([
      ["from", ["copilot_turn_traces"]],
      ["delete", [{ count: "exact" }]],
      ["lt", ["created_at", "2026-10-20T00:00:00.000Z"]],
    ]);
  });

  it("throws when the delete fails", async () => {
    result = { data: null, error: new Error("down"), count: null };
    await expect(deleteTurnTracesBefore("2026-10-20T00:00:00.000Z")).rejects.toThrow("down");
  });
});

describe("trace scope by thread and canvas", () => {
  it("lists only onboarding turns when no canvas is given", async () => {
    ops.length = 0; result = { data: [], error: null };
    await listTurnLines("c1", "2026-10-20T00:00:00.000Z", 10);
    expect(eqs()).toEqual([["client_id", "c1"], ["thread", "onboarding"]]);
  });

  it("lists one canvas's turns when a canvas is given", async () => {
    ops.length = 0; result = { data: [], error: null };
    await listTurnLines("c1", "2026-10-20T00:00:00.000Z", 10, "cv1");
    expect(eqs()).toEqual([["client_id", "c1"], ["thread", "canvas"], ["canvas_id", "cv1"]]);
  });

  it("scopes one trace read the same way", async () => {
    ops.length = 0; result = { data: null, error: null };
    await getTurnTrace("c1", "t1");
    expect(eqs()).toEqual([["client_id", "c1"], ["id", "t1"], ["thread", "onboarding"]]);
    ops.length = 0;
    await getTurnTrace("c1", "t1", "cv1");
    expect(eqs()).toEqual([["client_id", "c1"], ["id", "t1"], ["thread", "canvas"], ["canvas_id", "cv1"]]);
  });

  it("writes the canvas thread and id on a canvas turn", async () => {
    ops.length = 0; result = { data: null, error: null };
    const base = { clientId: "c1", messageId: null, createdBy: "u1", sentText: "x", tools: [], marks: [], durationMs: 1, trace: {} as never };
    await insertTurnTrace({ ...base, canvasId: "cv1" });
    await insertTurnTrace(base);
    const rows = ops.filter(([m]) => m === "insert").map(([, a]) => a[0] as Record<string, unknown>);
    expect(rows.map((r) => [r.thread, r.canvas_id])).toEqual([["canvas", "cv1"], ["onboarding", null]]);
  });
});
