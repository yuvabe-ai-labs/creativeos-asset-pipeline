import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const mockFrom = vi.fn();
vi.mock("@/lib/supabase/server", () => ({ createServerSupabase: () => ({ from: mockFrom }) }));
vi.mock("server-only", () => ({}));

import { claimFinish, completeFinish, getClipScript, getClipShots, getFinishHeard, failFinishIfLive, getFinishForRun, listReelFinishes, listWaitingReelIds, saveFinishLook, saveFinishStressed, saveFinishTransitions, saveFinishWords, setFinishSteps } from "./reel-finishes";
import { DEFAULT_TRANSITIONS } from "@/lib/reels/constants";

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
    expect(read.arg("select")).not.toMatch(/words|run_token|stressed|look/);
    // Of the kept transitions, only the first cut and its ranking (D740), never the whole value.
    expect(String(read.arg("select")).split(", ").filter((c) => c.includes("transitions"))).toEqual(["first_cut:transitions->cuts->0", "first_ranked:transitions->ranked->0"]);
    for (const column of ["reel_id", "version_id", "status", "steps", "output", "error", "faults", "notes", "trimmed", "made_with", "updated_at"]) expect(read.arg("select")).toContain(column);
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
    expect(takeover.arg("or")).toBe("status.eq.failed,and(status.eq.working,updated_at.lt.2026-12-30T09:25:00.000Z)");
  });
  it("takes over a failed finish and keeps the heard words", async () => {
    const takeover = chain({ data: [{ id: "f1" }] });
    queue(chain({ error: TAKEN }), takeover);
    const token = await claimFinish(claim);
    expect(token).toMatch(/^[0-9a-f-]{36}$/);
    // What the last run found is cleared. The heard words are not in the update, so they are kept.
    expect(takeover.arg("update")).toEqual({ status: "working", steps: [], error: null, output: null, faults: [], notes: [], made_with: null, run_token: token, updated_at: "2026-12-30T10:00:00.000Z" });
  });
  it("completing keeps what the check found, what it only notes, and what the end card was made with", async () => {
    const write = chain({});
    queue(write);
    const faults = [{ key: "not-in-script" as const, text: 'The captions say "um", which is not in the script.' }];
    await completeFinish("v1", "t1", "https://files/f.mp4", { notes: [], faults }, { captionStyle: "slam", transitions: DEFAULT_TRANSITIONS, endCard: "over", useName: false, end: { state: "waiting" } });
    expect(write.arg("update")).toEqual({ status: "done", output: "https://files/f.mp4", error: null, notes: [], faults, made_with: { captionStyle: "slam", transitions: DEFAULT_TRANSITIONS, endCard: "over", useName: false, end: { state: "waiting" } }, updated_at: "2026-12-30T10:00:00.000Z" });
  });
  it("keeps a clip's ranking by itself, for the run that owns the finish", async () => {
    const write = chain({});
    queue(write);
    await saveFinishStressed("v1", "t1", [7, 1]);
    expect(write.arg("update")).toEqual({ stressed: [7, 1], updated_at: "2026-12-30T10:00:00.000Z" });
    expect(write.calls).toContainEqual(["eq", "version_id", "v1"]);
    expect(write.calls).toContainEqual(["eq", "run_token", "t1"]);
  });
  it("keeps what was found in a clip by itself, for the run that owns the finish (0133)", async () => {
    const write = chain({});
    queue(write);
    const look = { cuts: [2.5], frames: [{ t: 0, found: [{ kind: "face" as const, x: 300, y: 400, w: 200, h: 260 }] }] };
    await saveFinishLook("v1", "t1", look);
    expect(write.arg("update")).toEqual({ look, updated_at: "2026-12-30T10:00:00.000Z" });
    expect(write.calls).toContainEqual(["eq", "version_id", "v1"]);
    expect(write.calls).toContainEqual(["eq", "run_token", "t1"]);
  });
  it("the run's own read names what it was made with and its ranking", async () => {
    const read = chain({ data: null });
    queue(read);
    await getFinishForRun("v1", "t1");
    for (const column of ["made_with", "stressed", "words", "look", "transitions"]) expect(read.arg("select")).toContain(column);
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
    // The last press fails a finish: it first looks for a file to go back to (none here), then fails it.
    const writes = [chain({}), chain({}), chain({}), chain({})];
    queue(writes[0], writes[1], writes[2], chain({ data: [] }), writes[3]);
    await saveFinishWords("v1", "t1", [{ text: "Hi", start: 0, end: 0.3 }]);
    await setFinishSteps("v1", "t1", [{ key: "listen", result: null }]);
    await completeFinish("v1", "t1", "https://files/finished.mp4", { notes: [], faults: [] }, { captionStyle: "highlight", transitions: DEFAULT_TRANSITIONS, endCard: "none", useName: false, end: { state: "off" } });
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
  it("keeps a clip's cuts and the model's ranking on its finish, for the run that owns it", async () => {
    const write = chain({});
    queue(write);
    const transitions = { cuts: [2.5], shots: 2, ranked: [["dip" as const]], order: [0] };
    await saveFinishTransitions("v1", "t1", transitions);
    expect(write.arg("update")).toMatchObject({ transitions });
    expect(write.calls).toContainEqual(["eq", "version_id", "v1"]);
    expect(write.calls).toContainEqual(["eq", "run_token", "t1"]);
  });
  it("reads every shot a clip was made from, also one with no line, and only that column", async () => {
    const read = chain({ data: { inputs_used: { clip: { shape: "9:16", seconds: 8, shots: [{ line: "Meet DermDoc." }, { line: "" }] } } } });
    queue(read);
    const shots = await getClipShots("v1");
    expect(shots).toHaveLength(2);
    expect(shots.map((s) => s.line)).toEqual(["Meet DermDoc.", ""]);
    expect(read.arg("select")).toBe("inputs_used");
    queue(chain({ data: null }));
    expect(await getClipShots("v1")).toEqual([]);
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

  describe("finishing a done reel again (D734)", () => {
    it("with redo, a done finish may be taken, and its file and what it was made with stay until replaced", async () => {
      const takeover = chain({ data: [{ id: "f1" }] });
      queue(chain({ error: TAKEN }), takeover);
      const token = await claimFinish(claim, { redo: true });
      expect(token).toMatch(/^[0-9a-f-]{36}$/);
      expect(takeover.arg("update")).toEqual({ status: "working", steps: [], error: null, run_token: token, updated_at: "2026-12-30T10:00:00.000Z" });
      expect(takeover.arg("or")).toBe("status.eq.failed,status.eq.done,and(status.eq.working,updated_at.lt.2026-12-30T09:25:00.000Z)");
    });
    it("without it, nothing of the last finish is kept: a run that then fails has no finished reel to go back to", async () => {
      const takeover = chain({ data: [{ id: "f1" }] });
      queue(chain({ error: TAKEN }), takeover);
      await claimFinish(claim);
      expect(takeover.arg("update")).toMatchObject({ output: null, made_with: null, faults: [], notes: [] });
    });
    it("without it, a done finish is never taken", async () => {
      const takeover = chain({ data: [] });
      queue(chain({ error: TAKEN }), takeover);
      expect(await claimFinish(claim)).toBeNull();
      expect(takeover.arg("or")).not.toContain("status.eq.done");
    });
    it("a run that fails while the reel still has its earlier file puts the reel back to finished, not to failed", async () => {
      const restore = chain({ data: [{ id: "f1" }] });
      queue(restore);
      await failFinishIfLive("v1", "t1", "This reel could not be finished. Try again.");
      expect(mockFrom).toHaveBeenCalledTimes(1);
      // It says so: the person pressed Finish again and the reel has the last look still.
      expect(restore.arg("update")).toEqual({ status: "done", error: "This reel could not be finished again. It still has the last look.", updated_at: "2026-12-30T10:00:00.000Z" });
      expect(restore.calls).toContainEqual(["eq", "version_id", "v1"]);
      expect(restore.calls).toContainEqual(["eq", "run_token", "t1"]);
      expect(restore.calls).toContainEqual(["eq", "status", "working"]);
      // A file, or a reel finished with captions off (no file, but made with a style): both are a finished reel to go back to.
      expect(restore.calls).toContainEqual(["or", "output.not.is.null,made_with.not.is.null"]);
    });
    it("with no file to go back to, it fails as before", async () => {
      const restore = chain({ data: [] });
      const fail = chain({});
      queue(restore, fail);
      await failFinishIfLive("v1", "t1", "This reel could not be finished. Try again.");
      expect(fail.arg("update")).toMatchObject({ status: "failed", error: "This reel could not be finished. Try again." });
      expect(fail.calls).toContainEqual(["eq", "status", "working"]);
    });
  });

  describe("the reels that wait for a logo (D742)", () => {
    it("reads the brand's reels, then the finishes that wait, and gives each reel once", async () => {
      const reels = chain({ data: [{ id: "r1" }, { id: "r2" }] });
      const waiting = chain({ data: [{ reel_id: "r1" }, { reel_id: "r1" }, { reel_id: "r2" }] });
      queue(reels, waiting);
      expect(await listWaitingReelIds("c1")).toEqual(["r1", "r2"]);
      expect(mockFrom.mock.calls.map((c) => c[0])).toEqual(["template_reels", "reel_clip_finishes"]);
      expect(reels.arg("select")).toBe("id");
      expect(reels.calls).toContainEqual(["eq", "client_id", "c1"]);
      expect(reels.calls).toContainEqual(["is", "removed_at", null]);
      expect(waiting.arg("select")).toBe("reel_id");
      expect(waiting.calls).toContainEqual(["in", "reel_id", ["r1", "r2"]]);
      expect(waiting.calls).toContainEqual(["eq", "made_with->end->>state", "waiting"]);
    });
    it("asks nothing more for a brand with no reels", async () => {
      queue(chain({ data: [] }));
      expect(await listWaitingReelIds("c1")).toEqual([]);
      expect(mockFrom).toHaveBeenCalledTimes(1);
    });
    it("a failed read throws: it is never 'nobody waits'", async () => {
      queue(chain({ error: new Error("down") }));
      await expect(listWaitingReelIds("c1")).rejects.toThrow("down");
      queue(chain({ data: [{ id: "r1" }] }), chain({ error: new Error("down too") }));
      await expect(listWaitingReelIds("c1")).rejects.toThrow("down too");
    });
  });

  it("the preview's read names only the heard words, the ranking, what was found and the transitions, by the clip's version (rule 8)", async () => {
    const read = chain({ data: { words: [{ text: "Hi", start: 0, end: 0.3 }], stressed: [0], look: null, transitions: null } });
    queue(read, chain({ data: null }));
    expect(await getFinishHeard("v1")).toEqual({ words: [{ text: "Hi", start: 0, end: 0.3 }], stressed: [0], look: null, transitions: null });
    expect(read.arg("select")).toBe("words, stressed, look, transitions");
    expect(read.calls).toContainEqual(["eq", "version_id", "v1"]);
    expect(await getFinishHeard("v1")).toBeNull();
  });
});
