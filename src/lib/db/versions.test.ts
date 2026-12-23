import { describe, it, expect, vi, beforeEach } from "vitest";

const mockFrom = vi.fn();
vi.mock("@/lib/supabase/server", () => ({
  createServerSupabase: () => ({ from: mockFrom }),
}));

import { setActiveVersion, listPictureInstructions, insertVersion, listReelVersions } from "./versions";

type Write = { table: string; values: Record<string, unknown>; eqCol: string; eqVal: string };

// Records every .from(t).update(v).eq(c, x) the call makes, in order.
function stubDb(opts?: { failOn?: string }) {
  const writes: Write[] = [];
  mockFrom.mockImplementation((table: string) => ({
    update: (values: Record<string, unknown>) => ({
      eq: async (eqCol: string, eqVal: string) => {
        writes.push({ table, values, eqCol, eqVal });
        return {
          error: opts?.failOn === table ? { message: `${table} write failed` } : null,
        };
      },
    }),
  }));
  return writes;
}

beforeEach(() => mockFrom.mockReset());

describe("setActiveVersion", () => {
  it("moves the active-version pointer on the node", async () => {
    const writes = stubDb();
    await setActiveVersion("node-1", "ver-2");

    const pointer = writes.find((w) => w.table === "nodes");
    expect(pointer).toEqual({
      table: "nodes",
      values: { active_version_id: "ver-2" },
      eqCol: "id",
      eqVal: "node-1",
    });
  });

  // D202. This second write looks redundant — it changes no state anyone reads — and that is
  // exactly why it is pinned here. The active-version POINTER lives on `nodes`, but the
  // on-canvas ApprovalBadge, the senior's queue counts and the maker's inbox all subscribe to
  // `node_versions` (D159/D179). Without touching the version row, a restore silently changes
  // which approval status is current and NO subscriber ever hears about it — TC-106/TC-107.
  // If this test fails because the write was removed as dead code, restore the write.
  it("bumps updated_at on the newly-active version, so the restore emits a realtime event", async () => {
    const writes = stubDb();
    await setActiveVersion("node-1", "ver-2");

    const ping = writes.find((w) => w.table === "node_versions");
    expect(ping, "setActiveVersion must touch node_versions — see D202").toBeDefined();
    expect(ping!.eqCol).toBe("id");
    expect(ping!.eqVal).toBe("ver-2"); // the version being made ACTIVE, not the node
    expect(typeof ping!.values.updated_at).toBe("string");
  });

  it("throws when the pointer move fails — nothing was restored", async () => {
    stubDb({ failOn: "nodes" });
    await expect(setActiveVersion("node-1", "ver-2")).rejects.toBeDefined();
  });

  // Liveness, not correctness: the pointer has already moved, so the restore SUCCEEDED. Other
  // clients just find out on their next load instead of immediately. Throwing here would report
  // a completed restore as a failure and invite the user to retry something already done.
  it("does not throw when only the realtime bump fails", async () => {
    stubDb({ failOn: "node_versions" });
    await expect(setActiveVersion("node-1", "ver-2")).resolves.toBeUndefined();
  });
});

describe("listPictureInstructions (D620)", () => {
  const rows = [
    { id: "v1", node_id: "c1", created_at: "2026-12-01", p_instruction: null, p_prompt: null, i_instruction: "@[Avatar: Kiran](a1) picks the pack" },
    { id: "v2", node_id: "c1", created_at: "2026-12-02", p_instruction: null, p_prompt: null, i_instruction: "warmer light" },
    { id: "v3", node_id: "c1", created_at: "2026-12-03", p_instruction: null, p_prompt: null, i_instruction: "wider frame" },
    { id: "g1", node_id: "g", created_at: "2026-12-01", p_instruction: null, p_prompt: "a red pouch", i_instruction: null },
  ];
  function stub() {
    const calls: Record<string, unknown[]> = {};
    mockFrom.mockImplementation((table: string) => {
      calls.table = [table];
      const q = {
        select: (cols: string) => { calls.select = [cols]; return q; },
        in: (col: string, ids: string[]) => { calls.in = [col, ids]; return q; },
        is: (col: string, v: unknown) => { calls.is = [col, v]; return q; },
        order: async () => ({ data: rows, error: null }),
      };
      return q;
    });
    return calls;
  }

  it("reads a Composite's instructions from inputs_used, oldest first, in one query by node", async () => {
    const calls = stub();
    const out = await listPictureInstructions([{ nodeId: "c1", versionId: "v3" }, { nodeId: "g", versionId: "g1" }]);
    expect(out.get("c1")).toEqual(["@[Avatar: Kiran](a1) picks the pack", "warmer light", "wider frame"]);
    expect(out.get("g")).toEqual(["a red pouch"]);
    expect(calls.in).toEqual(["node_id", ["c1", "g"]]);
    expect(calls.is).toEqual(["error", null]);
    // Only the instruction fields, never the composed prompt or the picture list.
    expect(String(calls.select[0])).toContain("inputs_used->>instruction");
    expect(String(calls.select[0])).not.toMatch(/inputs_used(,|\s|$)/);
  });

  it("stops at the version shown, so a restored version carries no later edit", async () => {
    stub();
    expect((await listPictureInstructions([{ nodeId: "c1", versionId: "v2" }])).get("c1")).toEqual(["@[Avatar: Kiran](a1) picks the pack", "warmer light"]);
  });

  it("asks nothing when there are no pictures", async () => {
    stub();
    expect((await listPictureInstructions([])).size).toBe(0);
    expect(mockFrom).not.toHaveBeenCalled();
  });
});

describe("a reel's versions (D711)", () => {
  function stubInsert() {
    const insert = vi.fn(() => ({ select: () => ({ single: async () => ({ data: { id: "v1" }, error: null }) }) }));
    mockFrom.mockReturnValue({ insert });
    return insert;
  }

  it("writes reel_id and a null node_id for a version a reel owns", async () => {
    const insert = stubInsert();
    await insertVersion({ reelId: "r1", output: "https://x/clip.mp4" });
    expect(insert).toHaveBeenCalledWith(expect.objectContaining({ node_id: null, reel_id: "r1" }));
  });

  it("sends no reel_id for a canvas version, so it works before migration 0128", async () => {
    const insert = stubInsert();
    await insertVersion({ nodeId: "n1" });
    const row = (insert.mock.calls[0] as unknown[])[0];
    expect(row).toMatchObject({ node_id: "n1" });
    expect(row).not.toHaveProperty("reel_id");
  });

  it("throws before any insert for both owners or neither", async () => {
    const insert = stubInsert();
    await expect(insertVersion({ nodeId: "n1", reelId: "r1" })).rejects.toThrow(/node or to a reel/);
    await expect(insertVersion({})).rejects.toThrow(/node or to a reel/);
    expect(mockFrom).not.toHaveBeenCalled();
    expect(insert).not.toHaveBeenCalled();
  });

  it("reads the clips of every reel in one query, oldest first, leaving out a failed one", async () => {
    const calls: Record<string, unknown[]> = {};
    const q = {
      select: (cols: string) => { calls.select = [cols]; return q; },
      in: (col: string, ids: string[]) => { calls.in = [col, ids]; return q; },
      is: (col: string, v: unknown) => { calls.is = [col, v]; return q; },
      order: async (col: string, o: unknown) => { calls.order = [col, o]; return { data: [{ id: "v1", reel_id: "r1" }], error: null }; },
    };
    mockFrom.mockReturnValue(q);
    await expect(listReelVersions(["r1", "r2"])).resolves.toEqual([{ id: "v1", reel_id: "r1" }]);
    expect(mockFrom).toHaveBeenCalledTimes(1);
    expect(calls.in).toEqual(["reel_id", ["r1", "r2"]]);
    expect(calls.is).toEqual(["error", null]);
    expect(calls.order).toEqual(["created_at", { ascending: true }]);
    expect(String(calls.select[0])).not.toContain("generated_output");
  });

  it("asks nothing for no reels", async () => {
    await expect(listReelVersions([])).resolves.toEqual([]);
    expect(mockFrom).not.toHaveBeenCalled();
  });
});
