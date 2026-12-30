import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const mockFrom = vi.fn();
vi.mock("@/lib/supabase/server", () => ({ createServerSupabase: () => ({ from: mockFrom }) }));
vi.mock("server-only", () => ({}));

import { claimFinish, completeFinish, getClipScript, getReelFinishSettings, setReelCaptions, stopFinish, failFinishIfLive, getFinishForRun, listReelFinishes, saveFinishWords, setFinishSteps } from "./reel-finishes";

type Call = [method: string, ...args: unknown[]];
function chain(result: { data?: unknown; error?: unknown }) {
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
const NOW = Date.parse("2026-12-30T10:00:00Z");
const TAKEN = { code: "23505", message: "duplicate key" };
const claim = { orgId: "o1", reelId: "r1", versionId: "v1" };

beforeEach(() => { mockFrom.mockReset(); vi.useFakeTimers(); vi.setSystemTime(NOW); });
afterEach(() => vi.useRealTimers());

describe("a clip's finish, in the database", () => {
  it("asks nothing for no reels", async () => {
    expect(await listReelFinishes([])).toEqual([]);
    expect(mockFrom).not.toHaveBeenCalled();
  });
  it("reads every reel's finishes in one query, naming its columns", async () => {
    const read = chain({ data: [{ id: "f1", reel_id: "r1", version_id: "v1" }] });
    queue(read);
    expect(await listReelFinishes(["r1", "r2"])).toHaveLength(1);
    expect(mockFrom).toHaveBeenCalledTimes(1);
    expect(read.calls).toContainEqual(["in", "reel_id", ["r1", "r2"]]);
    expect(read.arg("select")).not.toBe("*");
    // Rule 8: the board polls this; the heard words and the run's token are never downloaded for it.
    expect(read.arg("select")).not.toMatch(/words|run_token/);
    for (const column of ["reel_id", "version_id", "status", "steps", "output", "error", "faults", "notes", "kept", "as_made", "updated_at"]) expect(read.arg("select")).toContain(column);
  });
  it("claims a clip nobody has finished, and returns the run's token", async () => {
    const insert = chain({});
    queue(insert);
    const token = await claimFinish(claim);
    expect(token).toMatch(/^[0-9a-f-]{36}$/);
    expect(insert.arg("insert")).toEqual({ org_id: "o1", reel_id: "r1", version_id: "v1", run_token: token });
  });
  it("does not claim a clip a live run is finishing", async () => {
    const takeover = chain({ data: [] });
    queue(chain({ error: TAKEN }), takeover);
    expect(await claimFinish(claim)).toBeNull();
    expect(takeover.calls).toContainEqual(["eq", "version_id", "v1"]);
    // Only a failed row, or one nobody has touched for 35 minutes, can be taken over.
    expect(takeover.arg("or")).toBe("status.eq.failed,status.eq.stopped,and(status.eq.working,updated_at.lt.2026-12-30T09:25:00.000Z)");
  });
  it("takes over a failed finish and keeps the heard words", async () => {
    const takeover = chain({ data: [{ id: "f1" }] });
    queue(chain({ error: TAKEN }), takeover);
    const token = await claimFinish(claim);
    expect(token).toMatch(/^[0-9a-f-]{36}$/);
    // What the last run found is cleared; the heard words are not in the update, so they are kept.
    expect(takeover.arg("update")).toEqual({ status: "working", steps: [], error: null, output: null, faults: [], notes: [], as_made: null, kept: false, run_token: token, updated_at: "2026-12-30T10:00:00.000Z" });
  });
  it("a claim to keep a stopped reel says so on the row", async () => {
    const takeover = chain({ data: [{ id: "f1" }] });
    queue(chain({ error: TAKEN }), takeover);
    await claimFinish(claim, { kept: true });
    expect(takeover.arg("update")).toMatchObject({ kept: true, status: "working" });
  });
  it("a finished reel is taken over only when asked (captions turned off or on)", async () => {
    const takeover = chain({ data: [{ id: "f1" }] });
    queue(chain({ error: TAKEN }), takeover);
    await claimFinish(claim, { redo: true });
    expect(takeover.arg("or")).toBe("status.eq.failed,status.eq.stopped,status.eq.done,and(status.eq.working,updated_at.lt.2026-12-30T09:25:00.000Z)");
  });
  it("stops the finish its run still holds, with what the check found", async () => {
    const write = chain({});
    queue(write);
    const faults = [{ key: "past-the-end" as const, text: "A caption runs past the end of the clip." }];
    await stopFinish("v1", "t1", faults, []);
    expect(write.arg("update")).toEqual({ status: "stopped", faults, notes: [], updated_at: "2026-12-30T10:00:00.000Z" });
    expect(write.calls).toEqual(expect.arrayContaining([["eq", "version_id", "v1"], ["eq", "run_token", "t1"], ["eq", "status", "working"]]));
  });
  it("completing says why nothing was laid over, and keeps the notes and the kept faults", async () => {
    const write = chain({});
    queue(write);
    await completeFinish("v1", "t1", null, { asMade: "captions-off", notes: [], faults: [] });
    expect(write.arg("update")).toEqual({ status: "done", output: null, error: null, as_made: "captions-off", notes: [], faults: [], updated_at: "2026-12-30T10:00:00.000Z" });
  });
  it("throws when the claim fails for another reason", async () => {
    queue(chain({ error: { code: "42P01", message: "relation does not exist" } }));
    await expect(claimFinish(claim)).rejects.toMatchObject({ code: "42P01" });
  });
  it("reads the row only for the run that owns it", async () => {
    const read = chain({ data: null });
    queue(read);
    expect(await getFinishForRun("v1", "t1")).toBeNull();
    expect(read.calls).toContainEqual(["eq", "version_id", "v1"]);
    expect(read.calls).toContainEqual(["eq", "run_token", "t1"]);
  });
  it("every write is the owning run's alone", async () => {
    const writes = [chain({}), chain({}), chain({}), chain({})];
    queue(...writes);
    await saveFinishWords("v1", "t1", [{ text: "Hi", start: 0, end: 0.3 }]);
    await setFinishSteps("v1", "t1", [{ key: "listen", result: null }]);
    await completeFinish("v1", "t1", "https://files/finished.mp4", { asMade: null, notes: [], faults: [] });
    await failFinishIfLive("v1", "t1", "This reel could not be finished. Try again.");
    for (const w of writes) {
      expect(w.calls).toContainEqual(["eq", "version_id", "v1"]);
      expect(w.calls).toContainEqual(["eq", "run_token", "t1"]);
    }
    expect(writes[0].arg("update")).toMatchObject({ words: [{ text: "Hi", start: 0, end: 0.3 }] });
    expect(writes[2].arg("update")).toMatchObject({ status: "done", output: "https://files/finished.mp4", error: null });
    expect(writes[3].arg("update")).toMatchObject({ status: "failed", error: "This reel could not be finished. Try again." });
    // A finish that is already done is never turned into a failed one.
    expect(writes[3].calls).toContainEqual(["eq", "status", "working"]);
  });
  it("reads the script a clip was made from: its spoken lines, in shot order, and only that column", async () => {
    const read = chain({ data: { inputs_used: { clip: { shape: "9:16", seconds: 8, shots: [{ line: "Meet DermDoc." }, { line: "" }, { line: "Your skin's friend." }] } } } });
    queue(read);
    expect(await getClipScript("v1")).toEqual(["Meet DermDoc.", "Your skin's friend."]);
    expect(read.arg("select")).toBe("inputs_used");
    expect(read.calls).toContainEqual(["eq", "id", "v1"]);
    // A clip kept without its script, or a version that is gone: no lines, so nothing is respelt.
    queue(chain({ data: { inputs_used: { prompt: "x" } } }), chain({ data: null }));
    expect(await getClipScript("v1")).toEqual([]);
    expect(await getClipScript("v1")).toEqual([]);
  });
  it("reads a reel's finish settings, and treats anything else as none", async () => {
    queue(chain({ data: { finish_settings: { captions: "off" } } }), chain({ data: { finish_settings: {} } }), chain({ data: null }));
    expect(await getReelFinishSettings("r1")).toEqual({ captionsOff: true });
    expect(await getReelFinishSettings("r1")).toEqual({ captionsOff: false });
    expect(await getReelFinishSettings("r1")).toEqual({ captionsOff: false });
  });
  it("turns a reel's captions off and on, for the brand's own reel", async () => {
    const [off, on] = [chain({}), chain({})];
    queue(off, on);
    await setReelCaptions("c1", "r1", true);
    await setReelCaptions("c1", "r1", false);
    expect(off.arg("update")).toEqual({ finish_settings: { captions: "off" } });
    expect(on.arg("update")).toEqual({ finish_settings: {} });
    expect(off.calls).toEqual(expect.arrayContaining([["eq", "client_id", "c1"], ["eq", "id", "r1"]]));
  });
});
