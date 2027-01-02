import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  claimFinish: vi.fn(), failFinishIfLive: vi.fn(async () => undefined), listWaitingReelIds: vi.fn(), getReel: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/db/reel-finishes", () => ({ claimFinish: m.claimFinish, failFinishIfLive: m.failFinishIfLive, listWaitingReelIds: m.listWaitingReelIds }));
vi.mock("@/lib/db/reels", () => ({ getReel: m.getReel }));

import { DEFAULT_TRANSITIONS } from "../../constants";
import { finishWaitingReels } from "../waiting";

const SETTINGS = { captionStyle: "slam", transitions: DEFAULT_TRANSITIONS, endCard: "over", useName: false };
const waiting = (id: string, over: Record<string, unknown> = {}) => ({
  id, finishSettings: SETTINGS, endWords: { line: "Sleep on it", button: "Shop now", where: "" }, brand: { name: "DermDoc", hasLogo: true },
  clips: [{ id: `v-${id}`, status: "ready", shape: "9:16", videoUrl: `https://files/${id}.mp4`, finish: { status: "done", madeWith: SETTINGS, end: { state: "waiting" } } }], ...over,
});
const trigger = vi.fn();
const run = () => finishWaitingReels({ orgId: "o1", clientId: "c1" }, { trigger: trigger as never });
let logged: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  vi.clearAllMocks();
  logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
  m.claimFinish.mockResolvedValue("t1");
  m.getReel.mockImplementation(async (_client: string, id: string) => waiting(id));
  trigger.mockReset();
  trigger.mockResolvedValue({ id: "run-1" });
});

describe("a brand gets a logo: its waiting reels are finished again (D742)", () => {
  it("two waiting reels start two finishes, each keeping its file until the new one is made", async () => {
    m.listWaitingReelIds.mockResolvedValue(["r1", "r2"]);
    expect(await run()).toBe(2);
    expect(m.listWaitingReelIds).toHaveBeenCalledWith("c1");
    expect(m.claimFinish.mock.calls).toEqual([
      [{ orgId: "o1", reelId: "r1", versionId: "v-r1" }, { redo: true }], [{ orgId: "o1", reelId: "r2", versionId: "v-r2" }, { redo: true }],
    ]);
    expect(trigger).toHaveBeenCalledTimes(2);
    expect(logged).not.toHaveBeenCalled();
  });
  it("one that throws does not stop the other, and is logged", async () => {
    m.listWaitingReelIds.mockResolvedValue(["r1", "r2"]);
    m.getReel.mockImplementation(async (_client: string, id: string) => { if (id === "r1") throw new Error("down"); return waiting(id); });
    expect(await run()).toBe(1);
    expect(trigger).toHaveBeenCalledTimes(1);
    expect(logged).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({ reelId: "r1", error: "down" }));
  });
  it("one that has nothing to start is logged, not counted", async () => {
    m.listWaitingReelIds.mockResolvedValue(["r1"]);
    m.getReel.mockResolvedValue(null);
    expect(await run()).toBe(0);
    expect(logged).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({ reelId: "r1", result: "missing" }));
  });
  describe("only a reel that waits now", () => {
    const clip = (id: string, finish: unknown) => ({ id, status: "ready", shape: "9:16", videoUrl: `https://files/${id}.mp4`, finish });
    const WAITS = { status: "done", madeWith: SETTINGS, end: { state: "waiting" } };
    const leftAlone = async (over: Record<string, unknown>) => {
      m.listWaitingReelIds.mockResolvedValue(["r1"]);
      m.getReel.mockResolvedValue(waiting("r1", over));
      expect(await run()).toBe(0);
      expect(m.claimFinish).not.toHaveBeenCalled();
      expect(trigger).not.toHaveBeenCalled();
      // The reel is read once, and being left alone is no fault to log.
      expect(m.getReel).toHaveBeenCalledTimes(1);
      expect(logged).not.toHaveBeenCalled();
    };
    it("not one whose older version waits and whose newest finish failed", () =>
      leftAlone({ clips: [clip("v1", WAITS), clip("v2", { status: "failed", madeWith: null, end: null })] }));
    it("not one whose newest finish is being made, was made another way, or was never made", async () => {
      for (const finish of [{ status: "working", madeWith: SETTINGS, end: null }, { status: "done", madeWith: SETTINGS, end: { state: "no-words" } }, { status: "done", madeWith: SETTINGS, end: null }, null]) {
        m.getReel.mockClear();
        await leftAlone({ clips: [clip("v1", WAITS), clip("v2", finish)] });
      }
    });
    it("not one whose end card was set to None since", () => leftAlone({ finishSettings: { ...SETTINGS, endCard: "none" } }));
    it("one whose logo was skipped since is started: a skip counts only while the brand has no logo", async () => {
      m.listWaitingReelIds.mockResolvedValue(["r1"]);
      m.getReel.mockResolvedValue(waiting("r1", { finishSettings: { ...SETTINGS, useName: true } }));
      expect(await run()).toBe(1);
      expect(m.claimFinish).toHaveBeenCalledWith({ orgId: "o1", reelId: "r1", versionId: "v-r1" }, { redo: true });
    });
    it("one whose newest finish waits is started, whatever its older versions are", async () => {
      m.listWaitingReelIds.mockResolvedValue(["r1"]);
      m.getReel.mockResolvedValue(waiting("r1", { clips: [clip("v1", { status: "failed", madeWith: null, end: null }), clip("v2", WAITS)] }));
      expect(await run()).toBe(1);
      expect(m.claimFinish).toHaveBeenCalledWith({ orgId: "o1", reelId: "r1", versionId: "v2" }, { redo: true });
      expect(m.getReel).toHaveBeenCalledTimes(1);
    });
  });
  it("no waiting reel makes no call", async () => {
    m.listWaitingReelIds.mockResolvedValue([]);
    expect(await run()).toBe(0);
    expect(m.getReel).not.toHaveBeenCalled();
    expect(trigger).not.toHaveBeenCalled();
  });
  it("a list that cannot be read is logged, never thrown", async () => {
    m.listWaitingReelIds.mockRejectedValue(new Error("down"));
    expect(await run()).toBe(0);
    expect(logged).toHaveBeenCalled();
  });
});
