import { describe, it, expect, vi, beforeEach } from "vitest";
vi.mock("server-only", () => ({}));

// Every call made on the query chain, in order. The chain resolves to `result`.
const calls: [string, ...unknown[]][] = [];
let result: { data: unknown[] | null; error: unknown } = { data: [], error: null };
vi.mock("@/lib/supabase/server", () => ({
  createServerSupabase: () => {
    const chain: Record<string, unknown> = {};
    for (const m of ["from", "select", "eq", "not", "is"]) {
      chain[m] = (...args: unknown[]) => (calls.push([m, ...args]), chain);
    }
    chain.then = (resolve: (v: unknown) => unknown) => resolve(result);
    return chain;
  },
}));
vi.mock("../credit-transactions", () => ({ getReservationAmounts: async () => new Map() }));

import { sumAvatarCredits, sumClientAvatarCredits, sumScriptingCredits } from "../generations";

beforeEach(() => {
  calls.length = 0;
  result = { data: [], error: null };
});

// D653 — the brand's scripting spend, shown on the Scripts page.
describe("sumScriptingCredits", () => {
  it("counts this client's settled, charged script runs and nothing else", async () => {
    await sumScriptingCredits("client-1");
    expect(calls).toEqual([
      ["from", "generations"],
      ["select", "credits_charged"],
      ["eq", "client_id", "client-1"],
      ["not", "script_id", "is", null],
      // A canvas node's run is the canvas's, never scripting's.
      ["is", "node_id", null],
      ["eq", "status", "succeeded"],
      ["eq", "record_only", false],
    ]);
  });

  it("adds up the charged credits, reading a missing amount as 0", async () => {
    result = { data: [{ credits_charged: 40 }, { credits_charged: null }, { credits_charged: 25 }], error: null };
    expect(await sumScriptingCredits("client-1")).toBe(65);
  });

  it("is 0 for a client with no script runs", async () => {
    expect(await sumScriptingCredits("client-1")).toBe(0);
  });

  it("throws a failed read rather than reading it as 0", async () => {
    result = { data: null, error: new Error("boom") };
    await expect(sumScriptingCredits("client-1")).rejects.toThrow("boom");
  });
});

// D654 — the brand's avatar spend, shown on the Avatars page.
describe("sumClientAvatarCredits", () => {
  it("counts this client's settled, charged avatar runs and nothing else", async () => {
    await sumClientAvatarCredits("client-1");
    expect(calls).toEqual([
      ["from", "generations"],
      ["select", "credits_charged"],
      ["eq", "client_id", "client-1"],
      ["not", "avatar_id", "is", null],
      ["is", "node_id", null],
      // D712: an avatar created from a template reel counts in the reel's credits only.
      ["is", "reel_id", null],
      ["eq", "status", "succeeded"],
      ["eq", "record_only", false],
    ]);
  });

  it("adds up the charged credits, reading a missing amount as 0", async () => {
    result = { data: [{ credits_charged: 12 }, { credits_charged: null }, { credits_charged: 30 }], error: null };
    expect(await sumClientAvatarCredits("client-1")).toBe(42);
  });

  it("one avatar's own figure leaves out the run a template reel paid for (D712)", async () => {
    const avatarId = "11111111-1111-4111-8111-111111111111";
    await sumAvatarCredits(avatarId);
    expect(calls).toEqual([
      ["from", "generations"],
      ["select", "credits_charged"],
      ["eq", "avatar_id", avatarId],
      ["is", "reel_id", null],
      ["eq", "status", "succeeded"],
    ]);
  });

  it("throws a failed read rather than reading it as 0", async () => {
    result = { data: null, error: new Error("boom") };
    await expect(sumClientAvatarCredits("client-1")).rejects.toThrow("boom");
  });
});
