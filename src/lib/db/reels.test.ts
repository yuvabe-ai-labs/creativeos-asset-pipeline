import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { i1, night, product } from "@/lib/reels/__tests__/fixtures";

const mockFrom = vi.fn();
vi.mock("@/lib/supabase/server", () => ({ createServerSupabase: () => ({ from: mockFrom }) }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/db/profiles", () => ({ resolveDisplayNames: vi.fn(async () => new Map([["u1", "Priya"]])) }));

import { claimReel, failReelIfLive, getReel, insertReels, listBatch, listReelRows, reelCredits, removeReel, saveShotText, setSketch } from "./reels";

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

beforeEach(() => { mockFrom.mockReset(); vi.useFakeTimers(); vi.setSystemTime(NOW); });
afterEach(() => vi.useRealTimers());

describe("reel db access", () => {
  it("changes one of a shot's words and nothing of its sketch", async () => {
    const owner = chain({ data: { id: "r1" } });
    const read = chain({ data: { details: { happens: "old", seconds: 3 } } });
    const write = chain({ data: [{ id: "s1" }] });
    queue(owner, read, write);
    expect(await saveShotText("c1", "r1", "s1", "happens", "She opens the jar")).toBe(true);
    expect(owner.calls).toContainEqual(["eq", "client_id", "c1"]);
    expect(owner.calls).toContainEqual(["is", "removed_at", null]);
    expect(write.arg("update")).toEqual({ details: { happens: "She opens the jar", seconds: 3 } });
    expect(write.calls).toContainEqual(["eq", "reel_id", "r1"]);
  });
  it("changes nothing on another brand's reel", async () => {
    queue(chain({ data: null }));
    expect(await saveShotText("c2", "r1", "s1", "happens", "x")).toBe(false);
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
  it("reads a page of reels in three queries whatever their number", async () => {
    const reels = chain({ data: [row(), row({ id: "r2" })] });
    const shots = chain({ data: [{ id: "s1", reel_id: "r2", position: 0, details: {}, sketch_status: "ready", sketch_url: "u" }] });
    const charged = chain({ data: [{ reel_id: "r1", credits_charged: 12 }, { reel_id: "r1", credits_charged: 12 }] });
    queue(reels, shots, charged);
    const out = await listBatch("c1", "b1");
    expect(out.map((r) => [r.id, r.shots.length, r.credits])).toEqual([["r1", 0, 24], ["r2", 1, 0]]);
    expect(mockFrom).toHaveBeenCalledTimes(3);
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
    expect(await claimReel("c1", "r1", "drawing")).toBe(true);
    expect(q.arg("update")).toMatchObject({ status: "drawing", error: null });
    expect(q.arg("or")).toBe(`status.in.(ready,failed),updated_at.lt.${new Date(NOW - 15 * 60_000).toISOString()}`);
    queue(chain({ data: [] }));
    expect(await claimReel("c1", "r1", "drawing")).toBe(false);
  });
  it("fails a reel only while it is still being written or drawn", async () => {
    const q = chain({});
    queue(q);
    await failReelIfLive("r1", "This reel stopped. Try again.");
    expect(q.arg("update")).toMatchObject({ status: "failed", error: "This reel stopped. Try again." });
    expect(q.calls).toContainEqual(["eq", "id", "r1"]);
    expect(q.calls).toContainEqual(["in", "status", ["writing", "drawing"]]);
  });
  it("lists nothing, and asks nothing, for a person with no brands", async () => {
    expect(await listReelRows({ clientIds: [], orgId: "o1", userId: "u1" })).toEqual([]);
    expect(mockFrom).not.toHaveBeenCalled();
  });
  it("lists reels with their brand, who started them and what they cost", async () => {
    const reels = chain({ data: [row(), row({ id: "r2", created_by: "u2" })] });
    queue(reels, chain({ data: [{ reel_id: "r2", credits_charged: 60 }] }), chain({ data: [{ id: "c1", name: "DermDoc", slug: "dermdoc" }] }));
    const out = await listReelRows({ clientIds: ["c1"], orgId: "o1", userId: "u1" });
    expect(out.map((r) => [r.id, r.clientName, r.clientSlug, r.startedBy, r.mine, r.credits]))
      .toEqual([["r1", "DermDoc", "dermdoc", "Priya", true, 0], ["r2", "DermDoc", "dermdoc", "", false, 60]]);
    expect(reels.calls).toContainEqual(["eq", "org_id", "o1"]);
    expect(reels.calls).toContainEqual(["in", "client_id", ["c1"]]);
    expect(reels.calls).toContainEqual(["is", "removed_at", null]);
    expect(String(reels.arg("select"))).not.toContain("pictures");
  });
  it("sums only what was really charged", async () => {
    const q = chain({ data: [{ reel_id: "r1", credits_charged: 12 }, { reel_id: "r1", credits_charged: null }] });
    queue(q);
    expect(await reelCredits(["r1", "r2"])).toEqual(new Map([["r1", 12]]));
    expect(q.calls).toContainEqual(["eq", "status", "succeeded"]);
    expect(await reelCredits([])).toEqual(new Map());
  });
  it("starts one reel per idea with its shots, the product's pictures as they are now, and seconds still 0", async () => {
    const reels = chain({});
    const shots = chain({});
    queue(reels, shots);
    const ids = await insertReels({ orgId: "o1", clientId: "c1", userId: "u1", batchId: "b1", product, concept: night, ideas: [i1, { ...i1, id: "i2", title: "Second" }] });
    expect(ids).toHaveLength(2);
    const inserted = reels.arg("insert") as Array<Record<string, unknown>>;
    expect(inserted.map((r) => [r.id, r.position, r.batch_id, r.status])).toEqual([[ids[0], 0, "b1", "writing"], [ids[1], 1, "b1", "writing"]]);
    expect(inserted[0]).toMatchObject({ org_id: "o1", client_id: "c1", product_id: product.id, concept_id: night.id, product_name: product.name,
      concept_name: night.name, on_screen: "person", sound: "voice", pictures: product.pictures, created_by: "u1",
      idea: { title: i1.title, angle: i1.angle, place: i1.place, story: null } });
    const shotRows = shots.arg("insert") as Array<Record<string, unknown>>;
    expect(shotRows).toHaveLength(12);
    expect(shotRows[0]).toMatchObject({ org_id: "o1", reel_id: ids[0], position: 0,
      details: { ...i1.shots[0], seconds: 0, sound: "", line: "", speaker: "" } });
  });
});
