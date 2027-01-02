import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { i1, night, product } from "@/lib/reels/__tests__/fixtures";

const mockFrom = vi.fn();
const mockRpc = vi.fn();
vi.mock("@/lib/supabase/server", () => ({ createServerSupabase: () => ({ from: mockFrom, rpc: mockRpc }) }));
vi.mock("server-only", () => ({}));
const mockFinishes = vi.fn(async (_reelIds: string[]): Promise<unknown[]> => []);
vi.mock("@/lib/db/reel-finishes", () => ({ listReelFinishes: (ids: string[]) => mockFinishes(ids) }));
vi.mock("@/lib/db/profiles", () => ({ resolveDisplayNames: vi.fn(async () => new Map([["u1", "Priya"]])) }));

import { ReelShotsChangedError, getReelEndInfo, getReelFinishInfo, saveEndWordsIfEmpty, setReelEndWords, setReelFinishSettings, claimReel, countReelsOfIdeas, failReelIfLive, getReel, insertReels, listBatch, listReelRows, reelCredits, removeReel, saveScript, insertReelShot, saveShotChanges, saveShotsChanges, saveShotText, setReelShots, setSketch, takeReel } from "./reels";
import { DEFAULT_TRANSITIONS } from "@/lib/reels/constants";

type Call = [method: string, ...args: unknown[]];
function chain(result: { data?: unknown; error?: unknown; count?: number }) {
  const calls: Call[] = [];
  const c: Record<string, unknown> = new Proxy({}, {
    get(_, key: string) {
      if (key === "then") return (resolve: (v: unknown) => void) => resolve({ data: null, error: null, ...result });
      return (...args: unknown[]) => { calls.push([key, ...args]); return c; };
    },
  });
  return { c, calls, arg: (method: string) => calls.find((x) => x[0] === method)?.[1] };
}
const queue = (...chains: ReturnType<typeof chain>[]) => chains.forEach((x) => mockFrom.mockReturnValueOnce(x.c));

const NOW = Date.parse("2026-12-22T10:30:00Z");
const row = (over: Record<string, unknown> = {}) => ({
  id: "r1", client_id: "c1", batch_id: "b1", product_id: "p1", product_name: "Cream", concept_name: "Night routine", on_screen: "person",
  sound: "voice", status: "ready", error: null, created_by: "u1", created_at: "2026-12-22T09:00:00Z", updated_at: "2026-12-22T09:00:00Z",
  idea: { title: "Before bed", place: "Bathroom", story: null, angle: [] }, ...over,
});

/** What the sum in SQL answers: one row per reel that was charged. */
const charged = (...rows: Array<[string, number]>) => mockRpc.mockResolvedValueOnce({ data: rows.map(([reel_id, credits]) => ({ reel_id, credits })), error: null });

beforeEach(() => { mockFinishes.mockReset(); mockFinishes.mockResolvedValue([]); mockFrom.mockReset(); mockRpc.mockReset(); mockRpc.mockResolvedValue({ data: [], error: null }); vi.useFakeTimers(); vi.setSystemTime(NOW); });
afterEach(() => vi.useRealTimers());

describe("reel db access", () => {
  it("changes one of a shot's words and nothing of its sketch", async () => {
    const owner = chain({ data: { id: "r1", status: "ready", updated_at: "2026-12-22T10:29:00Z" } });
    const read = chain({ data: { details: { happens: "old", seconds: 3 } } });
    const write = chain({ data: [{ id: "s1" }] });
    queue(owner, read, write);
    expect(await saveShotText("c1", "r1", "s1", "happens", "She opens the jar")).toBe("saved");
    expect(owner.calls).toContainEqual(["eq", "client_id", "c1"]);
    expect(owner.calls).toContainEqual(["is", "removed_at", null]);
    expect(write.arg("update")).toEqual({ details: { happens: "She opens the jar", seconds: 3 } });
    expect(write.calls).toContainEqual(["eq", "reel_id", "r1"]);
  });
  it("writes several of a shot's words at once, over the words as they are now", async () => {
    const write = chain({ data: [{ id: "s1" }] });
    queue(chain({ data: { id: "r1", status: "ready", updated_at: "2026-12-22T10:29:00Z" } }), chain({ data: { details: { happens: "old", framing: "Close", seconds: 3 } } }), write);
    expect(await saveShotChanges("c1", "r1", "s1", { happens: "new", movement: "One press" })).toBe("saved");
    expect(write.arg("update")).toEqual({ details: { happens: "new", framing: "Close", movement: "One press", seconds: 3 } });
  });
  it("changes nothing on another brand's reel", async () => {
    queue(chain({ data: null }));
    expect(await saveShotText("c2", "r1", "s1", "happens", "x")).toBe("missing");
    expect(mockFrom).toHaveBeenCalledTimes(1);
  });
  it("writes a sketch's state and never the shot's words", async () => {
    const drawing = chain({});
    queue(drawing);
    await setSketch("s1", { status: "drawing" });
    expect(drawing.arg("update")).toEqual({ sketch_status: "drawing", sketch_started_at: new Date(NOW).toISOString(), sketch_error: null });
    const ready = chain({});
    queue(ready);
    await setSketch("s1", { status: "ready", url: "https://s/a.png", generationId: "g1" });
    expect(ready.arg("update")).toEqual({ sketch_status: "ready", sketch_url: "https://s/a.png", sketch_error: null, generation_id: "g1" });
    expect(Object.keys(ready.arg("update") as object)).not.toContain("details");
  });
  it("never reads a removed reel", async () => {
    const one = chain({ data: null });
    queue(one);
    expect(await getReel("c1", "r1")).toBeNull();
    expect(one.calls).toContainEqual(["is", "removed_at", null]);
    expect(one.calls).toContainEqual(["eq", "client_id", "c1"]);
    const many = chain({ data: [] });
    queue(many);
    expect(await listBatch("c1", "b1")).toEqual([]);
    expect(many.calls).toContainEqual(["is", "removed_at", null]);
    expect(many.calls).toContainEqual(["eq", "batch_id", "b1"]);
  });
  it("reads a page of reels in seven queries of its own (the finishes read is one more) whatever their number, clips and each reel's person included", async () => {
    const reels = chain({ data: [row(), row({ id: "r2" })] });
    const shots = chain({ data: [{ id: "s1", reel_id: "r2", position: 0, details: {}, sketch_status: "ready", sketch_url: "u" }] });
    const versions = chain({ data: [{ id: "v1", reel_id: "r1", inputs_used: {}, params_used: { durationSeconds: 8 }, model_used: "m", output: "https://x/v.mp4", created_at: "2026-12-22T10:00:00Z" }] });
    charged(["r1", 24]);
    mockRpc.mockResolvedValueOnce({ data: [{ id: "g2", reel_id: "r2", status: "running", error: null, model_used: "m", params_snapshot: {}, inputs_snapshot: {}, version_id: null, created_at: "2026-12-22T10:20:00Z" }], error: null });
    // Each reel's own person picture (D715): one read for the page, oldest first, so the newest is the reel's.
    const made = chain({ data: [{ reel_id: "r1", output_snapshot: "https://x/old.png", description: "first" }, { reel_id: "r1", output_snapshot: "https://x/new.png", description: "second" }] });
    const brands = chain({ data: [{ id: "c1", name: "DermDoc", logo_url: null }] });
    queue(reels, shots, versions, made, brands);
    const out = await listBatch("c1", "b1");
    expect(out.map((r) => r.person)).toEqual([{ url: "https://x/new.png", description: "second" }, null]);
    expect(made.calls).toContainEqual(["eq", "inputs_snapshot->>slot", "reel-person"]);
    expect(made.calls).toContainEqual(["in", "reel_id", ["r1", "r2"]]);
    expect(made.calls).toContainEqual(["eq", "status", "succeeded"]);
    expect(out.map((r) => [r.id, r.shots.length, r.credits])).toEqual([["r1", 0, 24], ["r2", 1, 0]]);
    expect(out.map((r) => r.clips.map((c) => [c.id, c.status]))).toEqual([[["v1", "ready"]], [["g2", "making"]]]);
    expect(mockFrom.mock.calls.length + mockRpc.mock.calls.length).toBe(7);
    // The brands of the page's reels (D740): one query, each brand asked for once, only the columns used.
    expect(brands.calls).toContainEqual(["in", "id", ["c1"]]);
    expect(brands.arg("select")).toBe("id, name, logo_url");
    expect(out.map((r) => r.brand)).toEqual([{ name: "DermDoc", hasLogo: false }, { name: "DermDoc", hasLogo: false }]);
  });
  it("removes a reel that is ready or failed, hidden and not erased", async () => {
    const q = chain({ data: [{ id: "r1" }] });
    queue(q);
    expect(await removeReel("c1", "r1", "u9")).toBe("removed");
    expect(q.arg("update")).toEqual({ removed_at: new Date(NOW).toISOString(), removed_by: "u9" });
    expect(q.calls).toContainEqual(["eq", "client_id", "c1"]);
    expect(q.calls).toContainEqual(["is", "removed_at", null]);
    expect(q.calls.some((c) => c[0] === "delete")).toBe(false);
  });
  it("lets a reel go only when it is not being written or drawn, or has stopped for 15 minutes", async () => {
    const q = chain({ data: [{ id: "r1" }] });
    queue(q);
    await removeReel("c1", "r1", "u9");
    expect(q.arg("or")).toBe(`status.in.(ready,failed),updated_at.lt.${new Date(NOW - 15 * 60_000).toISOString()}`);
  });
  it("says a reel being drawn is busy, and writes nothing more", async () => {
    queue(chain({ data: [] }), chain({ data: { id: "r1" } }));
    expect(await removeReel("c1", "r1", "u9")).toBe("busy");
    expect(mockFrom).toHaveBeenCalledTimes(2);
  });
  it("says another brand's reel is missing", async () => {
    queue(chain({ data: [] }), chain({ data: null }));
    expect(await removeReel("c2", "r1", "u9")).toBe("missing");
  });
  it("takes a reel for drawing only when nothing else is drawing it", async () => {
    const q = chain({ data: [{ id: "r1" }] });
    queue(q);
    const token = await claimReel("c1", "r1", "drawing");
    expect(token).toMatch(/^[0-9a-f-]{36}$/);
    expect(q.arg("update")).toMatchObject({ status: "drawing", error: null, run_token: token });
    expect(q.arg("or")).toBe(`status.in.(ready,failed),updated_at.lt.${new Date(NOW - 15 * 60_000).toISOString()}`);
    queue(chain({ data: [] }));
    expect(await claimReel("c1", "r1", "drawing")).toBeNull();
  });
  it("fails a reel only while it is still being written or drawn", async () => {
    const q = chain({});
    queue(q);
    await failReelIfLive("r1", "This reel stopped. Try again.");
    expect(q.arg("update")).toMatchObject({ status: "failed", error: "This reel stopped. Try again." });
    expect(q.calls).toContainEqual(["eq", "id", "r1"]);
    expect(q.calls).toContainEqual(["in", "status", ["writing", "drawing"]]);
  });
  const finishRow = (over: Record<string, unknown> = {}) => ({
    id: "f1", org_id: "o1", reel_id: "r1", version_id: "v1", status: "working", steps: [], words: null, output: null, error: null,
    run_token: "t", created_at: "2026-12-22T10:25:00Z", updated_at: "2026-12-22T10:25:00Z", ...over,
  });
  const pageOfOne = () => {
    queue(chain({ data: [row()] }), chain({ data: [] }),
      chain({ data: [{ id: "v1", reel_id: "r1", inputs_used: {}, params_used: {}, model_used: "m", output: "https://x/v.mp4", created_at: "2026-12-22T10:00:00Z" }] }), chain({ data: [] }), chain({ data: [] }));
  };
  it("reads every reel's finishes in one more query, whatever the number of reels (D730)", async () => {
    mockFinishes.mockResolvedValue([finishRow({ status: "done", output: "https://x/finished.mp4" })]);
    queue(chain({ data: [row(), row({ id: "r2" })] }), chain({ data: [] }),
      chain({ data: [{ id: "v1", reel_id: "r1", inputs_used: {}, params_used: {}, model_used: "m", output: "https://x/v.mp4", created_at: "2026-12-22T10:00:00Z" }] }), chain({ data: [] }), chain({ data: [] }));
    const out = await listBatch("c1", "b1");
    expect(mockFinishes).toHaveBeenCalledTimes(1);
    expect(mockFinishes).toHaveBeenCalledWith(["r1", "r2"]);
    expect(out[0].clips[0].finish).toMatchObject({ status: "done", url: "https://x/finished.mp4" });
  });
  it("before the finishes table exists, the board loads as it did before", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
    mockFinishes.mockRejectedValue(Object.assign(new Error("relation reel_clip_finishes does not exist"), { code: "42P01" }));
    pageOfOne();
    const out = await listBatch("c1", "b1");
    expect(out[0].clips.map((c) => [c.status, c.finish])).toEqual([["ready", null]]);
    expect(logged).toHaveBeenCalled();
    logged.mockRestore();
  });
  it("a list row carries the finish of its newest clip", async () => {
    mockFinishes.mockResolvedValue([finishRow({ reel_id: "r2", version_id: "v1" }), finishRow({ id: "f0", reel_id: "r2", version_id: "v0", status: "failed" })]);
    mockRpc.mockResolvedValueOnce({ data: [], error: null });
    mockRpc.mockResolvedValueOnce({ data: [{ id: "g1", reel_id: "r2", status: "succeeded", error: null, model_used: "m", params_snapshot: {}, inputs_snapshot: {}, version_id: "v1", created_at: "2026-12-22T10:00:00Z" }], error: null });
    queue(chain({ data: [row(), row({ id: "r2" })] }), chain({ data: [{ id: "c1", name: "DermDoc", slug: "dermdoc" }] }));
    const out = await listReelRows({ clientIds: ["c1"], orgId: "o1", userId: "u1" });
    expect(out.map((r) => [r.id, r.clip, r.finish])).toEqual([["r1", null, null], ["r2", "ready", "working"]]);
    expect(mockFinishes).toHaveBeenCalledTimes(1);
  });
  it("a finishes read that fails is never read as 'no finish': the read fails, so the page keeps what it had (rule 13)", async () => {
    mockFinishes.mockRejectedValue(new Error("down"));
    pageOfOne();
    await expect(listBatch("c1", "b1")).rejects.toThrow("down");
  });
  it("a list read before the finishes table exists still lists, with no finish", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
    mockFinishes.mockRejectedValue(Object.assign(new Error("missing"), { code: "PGRST205" }));
    mockRpc.mockResolvedValueOnce({ data: [], error: null });
    mockRpc.mockResolvedValueOnce({ data: [{ id: "g1", reel_id: "r1", status: "succeeded", error: null, model_used: "m", params_snapshot: {}, inputs_snapshot: {}, version_id: "v1", created_at: "2026-12-22T10:00:00Z" }], error: null });
    queue(chain({ data: [row()] }), chain({ data: [{ id: "c1", name: "DermDoc", slug: "dermdoc" }] }));
    const out = await listReelRows({ clientIds: ["c1"], orgId: "o1", userId: "u1" });
    expect(out.map((r) => [r.clip, r.finish])).toEqual([["ready", null]]);
    logged.mockRestore();
  });
  it("lists nothing, and asks nothing, for a person with no brands", async () => {
    expect(await listReelRows({ clientIds: [], orgId: "o1", userId: "u1" })).toEqual([]);
    expect(mockFrom).not.toHaveBeenCalled();
  });
  it("lists reels with their brand, who started them and what they cost", async () => {
    const reels = chain({ data: [row(), row({ id: "r2", created_by: "u2" })] });
    charged(["r2", 60]);
    mockRpc.mockResolvedValueOnce({ data: [{ id: "g1", reel_id: "r2", status: "succeeded", error: null, model_used: "m", params_snapshot: {}, inputs_snapshot: {}, version_id: "v1", created_at: "2026-12-22T10:00:00Z" }], error: null });
    queue(reels, chain({ data: [{ id: "c1", name: "DermDoc", slug: "dermdoc" }] }));
    const out = await listReelRows({ clientIds: ["c1"], orgId: "o1", userId: "u1" });
    expect(out.map((r) => r.clip)).toEqual([null, "ready"]);
    expect(out.map((r) => [r.id, r.clientName, r.clientSlug, r.startedBy, r.mine, r.credits]))
      .toEqual([["r1", "DermDoc", "dermdoc", "Priya", true, 0], ["r2", "DermDoc", "dermdoc", "", false, 60]]);
    expect(reels.calls).toContainEqual(["eq", "org_id", "o1"]);
    expect(reels.calls).toContainEqual(["in", "client_id", ["c1"]]);
    expect(reels.calls).toContainEqual(["is", "removed_at", null]);
    expect(String(reels.arg("select"))).not.toContain("pictures");
  });
  it("has what each reel was charged summed in the database, so no number of sketches cuts the total short", async () => {
    charged(["r1", 1236]);
    expect(await reelCredits(["r1", "r2"])).toEqual(new Map([["r1", 1236]]));
    expect(mockRpc).toHaveBeenCalledWith("template_reel_credits", { p_reel_ids: ["r1", "r2"] });
    expect(mockFrom).not.toHaveBeenCalled();
    mockRpc.mockClear();
    expect(await reelCredits([])).toEqual(new Map());
    expect(mockRpc).not.toHaveBeenCalled();
  });
  it("never shows a failed sum as nothing spent", async () => {
    mockRpc.mockResolvedValueOnce({ data: null, error: new Error("down") });
    await expect(reelCredits(["r1"])).rejects.toThrow("down");
  });
  it("starts one reel per idea with its shots, the product's pictures as they are now, and seconds still 0", async () => {
    const reels = chain({});
    const shots = chain({});
    queue(reels, shots);
    const made = await insertReels({ orgId: "o1", clientId: "c1", userId: "u1", batchId: "b1", product, concept: night, ideas: [i1, { ...i1, id: "i2", title: "Second" }] });
    const ids = made.map((r) => r.id);
    expect(ids).toHaveLength(2);
    const inserted = reels.arg("insert") as Array<Record<string, unknown>>;
    expect(inserted.map((r) => [r.id, r.position, r.batch_id, r.status])).toEqual([[ids[0], 0, "b1", "writing"], [ids[1], 1, "b1", "writing"]]);
    expect(inserted[0]).toMatchObject({ org_id: "o1", client_id: "c1", product_id: product.id, concept_id: night.id, product_name: product.name,
      concept_name: night.name, on_screen: "person", sound: "voice", pictures: product.pictures, created_by: "u1",
      idea: { id: "i1", title: i1.title, angle: i1.angle, place: i1.place, story: null } });
    // Each reel carries the token its first run must show (a run with another token does nothing).
    expect(inserted.map((r) => r.run_token)).toEqual(made.map((r) => r.token));
    expect(new Set(made.map((r) => r.token)).size).toBe(2);
    const shotRows = shots.arg("insert") as Array<Record<string, unknown>>;
    expect(shotRows).toHaveLength(12);
    expect(shotRows[0]).toMatchObject({ org_id: "o1", reel_id: ids[0], position: 0,
      details: { ...i1.shots[0], seconds: 0, sound: "", line: "", speaker: "" } });
  });

  // Whole-branch review, 2026-12-22.
  it("lets a run begin only with the token of the reel's latest start, and marks the reel as moving", async () => {
    const q = chain({ data: [{ id: "r1" }] });
    queue(q);
    expect(await takeReel("r1", "tok-1")).toBe(true);
    expect(q.arg("update")).toEqual({ updated_at: new Date(NOW).toISOString() });
    expect(q.calls).toContainEqual(["eq", "id", "r1"]);
    expect(q.calls).toContainEqual(["eq", "run_token", "tok-1"]);
    expect(q.calls).toContainEqual(["in", "status", ["writing", "drawing"]]);
    expect(q.calls).toContainEqual(["is", "removed_at", null]);
    queue(chain({ data: [] }));
    expect(await takeReel("r1", "old-token")).toBe(false);
  });
  it("a run that died fails only the reel it still holds", async () => {
    const q = chain({});
    queue(q);
    await failReelIfLive("r1", "This reel stopped. Try again.", "tok-1");
    expect(q.calls).toContainEqual(["eq", "run_token", "tok-1"]);
  });
  it("refuses a change to a shot's words while the script is being written, and writes nothing", async () => {
    for (const [status, seconds] of [["writing", 0], ["writing", 3], ["drawing", 0]] as const) {
      mockFrom.mockReset();
      queue(chain({ data: { id: "r1", status, updated_at: "2026-12-22T10:29:00Z" } }), chain({ data: { details: { happens: "old", seconds } } }));
      expect(await saveShotText("c1", "r1", "s1", "happens", "new")).toBe("busy");
      expect(mockFrom).toHaveBeenCalledTimes(2);
    }
  });
  it("takes a change to a shot's words while its sketches are drawn, and on a reel that stopped long ago", async () => {
    queue(chain({ data: { id: "r1", status: "drawing", updated_at: "2026-12-22T10:29:00Z" } }), chain({ data: { details: { seconds: 3 } } }), chain({ data: [{ id: "s1" }] }));
    expect(await saveShotText("c1", "r1", "s1", "happens", "new")).toBe("saved");
    queue(chain({ data: { id: "r1", status: "writing", updated_at: "2026-12-22T10:00:00Z" } }), chain({ data: { details: { seconds: 0 } } }), chain({ data: [{ id: "s1" }] }));
    expect(await saveShotText("c1", "r1", "s1", "happens", "new")).toBe("saved");
  });
  it("lays a script over the shots as they are now: only seconds, sound, line and speaker are written", async () => {
    const read = chain({ data: [{ position: 0, details: { happens: "Edited while it was written", framing: "Close", seconds: 0, sound: "", line: "", speaker: "" } }] });
    const write = chain({});
    queue(read, write);
    await saveScript("r1", [{ ...i1.shots[0], happens: "As first read", seconds: 4, sound: "Room tone", line: "Hello", speaker: "Her" }]);
    expect(read.calls).toContainEqual(["eq", "reel_id", "r1"]);
    expect(write.arg("update")).toEqual({ details: { happens: "Edited while it was written", framing: "Close", seconds: 4, sound: "Room tone", line: "Hello", speaker: "Her" } });
    expect(write.calls).toContainEqual(["eq", "position", 0]);
  });
  it("counts the reels already made from some ideas, removed ones aside", async () => {
    const q = chain({ count: 2 });
    queue(q);
    expect(await countReelsOfIdeas("c1", ["i1", "i2"])).toBe(2);
    expect(q.calls).toContainEqual(["eq", "client_id", "c1"]);
    expect(q.calls).toContainEqual(["in", "idea->>id", ["i1", "i2"]]);
    expect(q.calls).toContainEqual(["is", "removed_at", null]);
  });
  it("sets a reel's shots through one function in the database, and throws what it answers", async () => {
    await setReelShots("r1", ["a", "b"]);
    expect(mockRpc).toHaveBeenCalledWith("set_template_reel_shots", { p_reel_id: "r1", p_ids: ["a", "b"], p_remove: null });
    await setReelShots("r1", ["a"], "b");
    expect(mockRpc).toHaveBeenLastCalledWith("set_template_reel_shots", { p_reel_id: "r1", p_ids: ["a"], p_remove: "b" });
    mockRpc.mockResolvedValueOnce({ data: null, error: new Error("the order must name shots of this reel, each once, and at least one") });
    await expect(setReelShots("r1", [])).rejects.toThrow("the order must name");
  });
  it("says so when the reel has a shot the order does not name", async () => {
    mockRpc.mockResolvedValueOnce({ data: null, error: { message: "the reel has a shot this order does not name", code: "P0001" } });
    await expect(setReelShots("r1", ["a"])).rejects.toBeInstanceOf(ReelShotsChangedError);
  });
  it("keeps a new shot last, and returns its id, when another shot was added at the same moment", async () => {
    queue(chain({ data: { id: "new" } }));
    mockRpc.mockResolvedValueOnce({ data: null, error: { message: "the reel has a shot this order does not name", code: "P0001" } });
    expect(await insertReelShot({ orgId: "o1", reelId: "r1", at: 0, text: { ...i1.shots[0], seconds: 2, sound: "", line: "", speaker: "" }, ids: ["a"] })).toBe("new");
  });
  it("adds a shot last, then puts it where it belongs", async () => {
    const insert = chain({ data: { id: "new" } });
    queue(insert);
    const id = await insertReelShot({ orgId: "o1", reelId: "r1", at: 1, text: { ...i1.shots[0], seconds: 2, sound: "", line: "", speaker: "" }, ids: ["a", "b"] });
    expect(id).toBe("new");
    expect(insert.arg("insert")).toEqual({ org_id: "o1", reel_id: "r1", position: 2, details: { ...i1.shots[0], seconds: 2, sound: "", line: "", speaker: "" } });
    expect(mockRpc).toHaveBeenCalledWith("set_template_reel_shots", { p_reel_id: "r1", p_ids: ["a", "new", "b"], p_remove: null });
  });
  it("leaves the new shot last, logs why, and returns its id when it cannot be put in place for any reason", async () => {
    queue(chain({ data: { id: "new" } }));
    const down = new Error("down");
    mockRpc.mockResolvedValueOnce({ data: null, error: down });
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await insertReelShot({ orgId: "o1", reelId: "r1", at: 0, text: { ...i1.shots[0], seconds: 2, sound: "", line: "", speaker: "" }, ids: ["a"] })).toBe("new");
    expect(log).toHaveBeenCalledWith("[template-reel-shots] could not place the new shot; it stays last", expect.objectContaining({ reelId: "r1", shotId: "new" }));
    log.mockRestore();
  });
  it("still throws when the insert itself fails", async () => {
    queue(chain({ error: new Error("insert down") }));
    await expect(insertReelShot({ orgId: "o1", reelId: "r1", at: 0, text: { ...i1.shots[0], seconds: 2, sound: "", line: "", speaker: "" }, ids: ["a"] })).rejects.toThrow("insert down");
    expect(mockRpc).not.toHaveBeenCalled();
  });
  it("writes the words of several shots together, each over its own stored words", async () => {
    const owner = chain({ data: { id: "r1", status: "ready", updated_at: "2026-12-22T10:29:00Z" } });
    const read = chain({ data: [{ id: "s1", details: { line: "old", seconds: 3 } }, { id: "s2", details: { line: "older", seconds: 2 } }] });
    const w1 = chain({ data: [{ id: "s1" }] });
    const w2 = chain({ data: [{ id: "s2" }] });
    queue(owner, read, w1, w2);
    expect(await saveShotsChanges("c1", "r1", [{ shotId: "s1", changes: { line: "A" } }, { shotId: "s2", changes: { line: "B", speaker: "Her" } }])).toBe("saved");
    expect(owner.calls).toContainEqual(["eq", "client_id", "c1"]);
    expect(w1.arg("update")).toEqual({ details: { line: "A", seconds: 3 } });
    expect(w2.arg("update")).toEqual({ details: { line: "B", seconds: 2, speaker: "Her" } });
    expect(w2.calls).toContainEqual(["eq", "id", "s2"]);
    expect(mockFrom).toHaveBeenCalledTimes(4);
  });
  it("changes nothing of another brand's reel or of a reel being written, and writes nothing for an empty list", async () => {
    queue(chain({ data: null }));
    expect(await saveShotsChanges("c2", "r1", [{ shotId: "s1", changes: { line: "A" } }])).toBe("missing");
    mockFrom.mockReset();
    queue(chain({ data: { id: "r1", status: "writing", updated_at: "2026-12-22T10:29:00Z" } }), chain({ data: [{ id: "s1", details: { seconds: 3 } }] }));
    expect(await saveShotsChanges("c1", "r1", [{ shotId: "s1", changes: { line: "A" } }])).toBe("busy");
    expect(mockFrom).toHaveBeenCalledTimes(2);
    mockFrom.mockReset();
    expect(await saveShotsChanges("c1", "r1", [])).toBe("saved");
    expect(mockFrom).not.toHaveBeenCalled();
  });

  describe("a reel's finish settings (0132, D734)", () => {
    it("saves a new style on this brand's reel, over what is kept", async () => {
      const read = chain({ data: { finish_settings: { captionStyle: "highlight" } } });
      const write = chain({ data: [{ id: "r1" }] });
      queue(read, write);
      expect(await setReelFinishSettings("c1", "r1", { captionStyle: "slam", transitions: DEFAULT_TRANSITIONS, endCard: "over", useName: false })).toEqual({ captionStyle: "slam", transitions: DEFAULT_TRANSITIONS, endCard: "over", useName: false });
      expect(read.arg("select")).toBe("finish_settings");
      for (const q of [read, write]) {
        expect(q.calls).toContainEqual(["eq", "client_id", "c1"]);
        expect(q.calls).toContainEqual(["eq", "id", "r1"]);
        expect(q.calls).toContainEqual(["is", "removed_at", null]);
      }
      expect(write.arg("update")).toEqual({ finish_settings: { captionStyle: "slam", transitions: DEFAULT_TRANSITIONS, endCard: "over", useName: false } });
    });
    it("writes nothing when the style is the one already kept (rule 4)", async () => {
      queue(chain({ data: { finish_settings: { captionStyle: "slam" } } }));
      expect(await setReelFinishSettings("c1", "r1", { captionStyle: "slam", transitions: DEFAULT_TRANSITIONS, endCard: "over", useName: false })).toEqual({ captionStyle: "slam", transitions: DEFAULT_TRANSITIONS, endCard: "over", useName: false });
      expect(mockFrom).toHaveBeenCalledTimes(1);
    });
    it("writes nothing when only the order of the tiles differs (rule 4), and writes a tile more", async () => {
      queue(chain({ data: { finish_settings: { captionStyle: "slam", transitions: ["dip", "zoom", "flash", "leak"], endCard: "over", useName: false } } }));
      expect(await setReelFinishSettings("c1", "r1", { captionStyle: "slam", transitions: DEFAULT_TRANSITIONS, endCard: "over", useName: false })).toEqual({ captionStyle: "slam", transitions: DEFAULT_TRANSITIONS, endCard: "over", useName: false });
      expect(mockFrom).toHaveBeenCalledTimes(1);
      const write = chain({ data: [{ id: "r1" }] });
      queue(chain({ data: { finish_settings: { captionStyle: "slam" } } }), write);
      await setReelFinishSettings("c1", "r1", { captionStyle: "slam", transitions: ["flash", "leak", "zoom", "whip", "dip"], endCard: "over", useName: false });
      expect(write.arg("update")).toEqual({ finish_settings: { captionStyle: "slam", transitions: ["flash", "leak", "zoom", "whip", "dip"], endCard: "over", useName: false } });
    });
    it("a reel never given a style holds the default: choosing it writes nothing, choosing another writes", async () => {
      queue(chain({ data: { finish_settings: {} } }));
      await setReelFinishSettings("c1", "r1", { captionStyle: "highlight", transitions: DEFAULT_TRANSITIONS, endCard: "over", useName: false });
      expect(mockFrom).toHaveBeenCalledTimes(1);
      const write = chain({ data: [{ id: "r1" }] });
      queue(chain({ data: { finish_settings: {} } }), write);
      await setReelFinishSettings("c1", "r1", { captionStyle: "none", transitions: DEFAULT_TRANSITIONS, endCard: "over", useName: false });
      expect(write.arg("update")).toEqual({ finish_settings: { captionStyle: "none", transitions: DEFAULT_TRANSITIONS, endCard: "over", useName: false } });
    });
    it("keeps the reel's end card when the sender leaves it out", async () => {
      const write = chain({ data: [{ id: "r1" }] });
      queue(chain({ data: { finish_settings: { captionStyle: "slam", endCard: "full", useName: true } } }), write);
      expect(await setReelFinishSettings("c1", "r1", { captionStyle: "none", transitions: DEFAULT_TRANSITIONS }))
        .toEqual({ captionStyle: "none", transitions: DEFAULT_TRANSITIONS, endCard: "full", useName: true });
      expect(write.arg("update")).toEqual({ finish_settings: { captionStyle: "none", transitions: DEFAULT_TRANSITIONS, endCard: "full", useName: true } });
    });
    it("another brand's reel, or one that is gone, is null and nothing is written", async () => {
      queue(chain({ data: null }));
      expect(await setReelFinishSettings("c2", "r1", { captionStyle: "slam", transitions: DEFAULT_TRANSITIONS, endCard: "over", useName: false })).toBeNull();
      expect(mockFrom).toHaveBeenCalledTimes(1);
    });
    it("a finish run reads the reel's style and its product's name in one query", async () => {
      const read = chain({ data: { finish_settings: { captionStyle: "karaoke" }, product_name: "Cream" } });
      queue(read);
      expect(await getReelFinishInfo("r1")).toEqual({ settings: { captionStyle: "karaoke", transitions: DEFAULT_TRANSITIONS, endCard: "over", useName: false }, productName: "Cream" });
      expect(read.arg("select")).toBe("finish_settings, product_name");
      expect(mockFrom).toHaveBeenCalledTimes(1);
    });
    it("the board reads a reel's style with the reel", async () => {
      const read = chain({ data: row({ finish_settings: { captionStyle: "editorial" } }) });
      queue(read, chain({ data: [] }), chain({ data: [] }), chain({ data: [] }), chain({ data: [] }));
      const reel = await getReel("c1", "r1");
      expect(read.arg("select")).toContain("finish_settings");
      expect(reel?.finishSettings).toEqual({ captionStyle: "editorial", transitions: DEFAULT_TRANSITIONS, endCard: "over", useName: false });
      // A reel never given a style reads as the default.
      queue(chain({ data: row() }), chain({ data: [] }), chain({ data: [] }), chain({ data: [] }), chain({ data: [] }));
      expect((await getReel("c1", "r1"))?.finishSettings).toEqual({ captionStyle: "highlight", transitions: DEFAULT_TRANSITIONS, endCard: "over", useName: false });
    });
  });

  describe("the end card (D740)", () => {
    const WORDS = { line: "Sleep on it", button: "Shop now", where: "Nykaa" };
    const details = { fixed: { where_to_buy: { value: "Nykaa", source: "you", found: "" } } };
    it("reads the reel, then its brand and its product, only the columns it uses", async () => {
      const reel = chain({ data: { client_id: "c1", product_id: "p1", end_card: WORDS } });
      const brand = chain({ data: { name: "DermDoc", logo_url: "https://files/logo.png" } });
      const item = chain({ data: { details, page_url: "https://www.dermdoc.in/cream" } });
      queue(reel, brand, item);
      expect(await getReelEndInfo("r1")).toEqual({ words: WORDS, brandName: "DermDoc", logoUrl: "https://files/logo.png", where: "Nykaa" });
      expect(mockFrom.mock.calls.map((c) => c[0])).toEqual(["template_reels", "clients", "client_products"]);
      expect([reel, brand, item].map((q) => q.arg("select"))).toEqual(["client_id, product_id, end_card", "name, logo_url", "details, page_url"]);
      expect(brand.calls).toContainEqual(["eq", "id", "c1"]);
      expect(item.calls).toContainEqual(["eq", "id", "p1"]);
    });
    it("no words, no logo, and a product that says nothing but its page", async () => {
      queue(chain({ data: { client_id: "c1", product_id: "p1", end_card: null } }), chain({ data: { name: "DermDoc", logo_url: null } }), chain({ data: { details: null, page_url: "https://www.dermdoc.in/cream" } }));
      expect(await getReelEndInfo("r1")).toEqual({ words: null, brandName: "DermDoc", logoUrl: null, where: "dermdoc.in" });
    });
    it("a product that is gone leaves where to buy empty", async () => {
      queue(chain({ data: { client_id: "c1", product_id: "p1", end_card: null } }), chain({ data: { name: "DermDoc", logo_url: null } }), chain({ data: null }));
      expect((await getReelEndInfo("r1")).where).toBe("");
      mockFrom.mockClear();
      queue(chain({ data: { client_id: "c1", product_id: null, end_card: null } }), chain({ data: { name: "DermDoc", logo_url: null } }));
      expect((await getReelEndInfo("r1")).where).toBe("");
      expect(mockFrom).toHaveBeenCalledTimes(2);
    });
    it("a failed read throws: it is never taken for a brand with no logo", async () => {
      queue(chain({ data: { client_id: "c1", product_id: "p1", end_card: null } }), chain({ error: new Error("down") }), chain({ data: null }));
      await expect(getReelEndInfo("r1")).rejects.toThrow("down");
    });
    it("the board knows whether the reel's brand has a logo", async () => {
      const read = (brand: ReturnType<typeof chain>) => { queue(chain({ data: row() }), chain({ data: [] }), chain({ data: [] }), chain({ data: [] }), brand); return getReel("c1", "r1"); };
      expect((await read(chain({ data: [{ id: "c1", name: "DermDoc", logo_url: "https://files/logo.png" }] })))?.brand).toEqual({ name: "DermDoc", hasLogo: true });
      expect((await read(chain({ data: [{ id: "c1", name: "DermDoc", logo_url: null }] })))?.brand).toEqual({ name: "DermDoc", hasLogo: false });
      // A brand that cannot be found never reads as a wait, and a failed read is never "no logo" (rule 13).
      expect((await read(chain({ data: [] })))?.brand).toEqual({ name: "", hasLogo: true });
      await expect(read(chain({ error: new Error("down") }))).rejects.toThrow("down");
    });
    it("a line of the list waits while its newest finish waits and its look is not None, from rows it already reads", async () => {
      const line = async (finish: Record<string, unknown>, settings: unknown, logo_url: string | null = null) => {
        mockFrom.mockClear();
        mockFinishes.mockResolvedValue([{ reel_id: "r1", version_id: "v1", status: "done", output: "u", updated_at: "2026-12-22T10:25:00Z", ...finish }]);
        mockRpc.mockResolvedValueOnce({ data: [], error: null });
        mockRpc.mockResolvedValueOnce({ data: [{ id: "g1", reel_id: "r1", status: "succeeded", version_id: "v1", created_at: "2026-12-22T10:00:00Z" }], error: null });
        const brands = chain({ data: [{ id: "c1", name: "DermDoc", slug: "dermdoc", logo_url }] });
        queue(chain({ data: [row({ finish_settings: settings })] }), brands);
        const [out] = await listReelRows({ clientIds: ["c1"], orgId: "o1", userId: "u1" });
        expect(mockFrom).toHaveBeenCalledTimes(2);
        expect(brands.arg("select")).toBe("id, name, slug, logo_url");
        return out.waits;
      };
      const waiting = { made_with: { captionStyle: "slam", end: { state: "waiting" } } };
      expect(await line(waiting, { endCard: "over" })).toBe(true);
      // A reel never given a look starts on the last shot.
      expect(await line(waiting, {})).toBe(true);
      expect(await line(waiting, { endCard: "none" })).toBe(false);
      // The brand has a logo by now, or its name was chosen: it waits for no logo.
      expect(await line(waiting, { endCard: "over" }, "https://files/logo.png")).toBe(false);
      expect(await line(waiting, { endCard: "over", useName: true })).toBe(false);
      expect(await line({ made_with: { captionStyle: "slam" } }, { endCard: "over" })).toBe(false);
      expect(await line({ made_with: { end: { state: "no-words" } } }, { endCard: "over" })).toBe(false);
      // Being finished again: what it was made with is still on the row, but it waits for nothing now.
      expect(await line({ ...waiting, status: "working" }, { endCard: "over" })).toBe(false);
    });
    it("saves a person's words on this brand's reel, whole", async () => {
      const write = chain({ data: [{ id: "r1" }] });
      queue(write);
      expect(await setReelEndWords("c1", "r1", WORDS)).toEqual(WORDS);
      expect(mockFrom).toHaveBeenCalledWith("template_reels");
      expect(write.arg("update")).toEqual({ end_card: WORDS });
      for (const filter of [["eq", "client_id", "c1"], ["eq", "id", "r1"], ["is", "removed_at", null]]) expect(write.calls).toContainEqual(filter);
    });
    it("another brand's reel, or one that is gone, is null; a failed write throws", async () => {
      queue(chain({ data: [] }));
      expect(await setReelEndWords("c2", "r1", WORDS)).toBeNull();
      queue(chain({ error: new Error("down") }));
      await expect(setReelEndWords("c1", "r1", WORDS)).rejects.toThrow("down");
    });
    it("keeps a model's words only while the reel has none", async () => {
      const write = chain({ data: [{ id: "r1" }] });
      queue(write);
      expect(await saveEndWordsIfEmpty("r1", WORDS)).toBe(true);
      expect(write.arg("update")).toEqual({ end_card: WORDS });
      expect(write.calls).toContainEqual(["eq", "id", "r1"]);
      expect(write.calls).toContainEqual(["is", "end_card", null]);
      expect(mockFrom).toHaveBeenCalledTimes(1);
    });
    it("or over a row whose line and button are both empty", async () => {
      const over = chain({ data: [{ id: "r1" }] });
      queue(chain({ data: [] }), over);
      expect(await saveEndWordsIfEmpty("r1", WORDS)).toBe(true);
      expect(over.arg("update")).toEqual({ end_card: WORDS });
      expect(over.calls).toContainEqual(["eq", "id", "r1"]);
      expect(over.calls).toContainEqual(["eq", "end_card->>line", ""]);
      expect(over.calls).toContainEqual(["eq", "end_card->>button", ""]);
    });
    it("a person's words that got there first stay, and it says so", async () => {
      queue(chain({ data: [] }), chain({ data: [] }));
      expect(await saveEndWordsIfEmpty("r1", WORDS)).toBe(false);
    });
  });
});
