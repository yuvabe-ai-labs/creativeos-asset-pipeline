import { describe, expect, it, vi, beforeEach } from "vitest";

const m = vi.hoisted(() => ({
  claimFinish: vi.fn(async (): Promise<string | null> => "t1"),
  failFinishIfLive: vi.fn(async () => undefined),
  getReel: vi.fn(async (): Promise<unknown> => null),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/db/reel-finishes", () => ({ claimFinish: m.claimFinish, failFinishIfLive: m.failFinishIfLive }));
vi.mock("@/lib/db/reels", () => ({ getReel: m.getReel }));

import { DEFAULT_TRANSITIONS, FINISH_FAILED, REEL_FINISH_TASK } from "../../constants";
import { startFinishOfNewest, startReelFinish } from "../start";

const args = { orgId: "o1", clientId: "c1", reelId: "r1", versionId: "v1", clipUrl: "https://files/clip.mp4", shape: "9:16" as const };
const trigger = vi.fn(async () => ({ id: "run-1" }));
const deps = { trigger: trigger as never };
const clip = (over: Record<string, unknown> = {}) => ({ id: "v1", status: "ready", shape: "9:16", videoUrl: "https://files/clip.mp4", finish: null, ...over });
const HIGHLIGHT = { captionStyle: "highlight", transitions: DEFAULT_TRANSITIONS };
const SLAM = { captionStyle: "slam", transitions: DEFAULT_TRANSITIONS };
const WORDS = { line: "Sleep on it", button: "Shop now", where: "Nykaa" };

beforeEach(() => { vi.clearAllMocks(); m.claimFinish.mockResolvedValue("t1"); delete process.env.REEL_FINISH_MACHINE; });

describe("starting a clip's finish", () => {
  it("leaves a wide clip as it was made", async () => {
    expect(await startReelFinish({ ...args, shape: "16:9" }, deps)).toBe("wide");
    expect(m.claimFinish).not.toHaveBeenCalled();
    expect(trigger).not.toHaveBeenCalled();
  });
  it("claims the clip and starts one task with the claim's token", async () => {
    expect(await startReelFinish(args, deps)).toBe("started");
    expect(m.claimFinish).toHaveBeenCalledWith({ orgId: "o1", reelId: "r1", versionId: "v1" }, { redo: false });
    expect(trigger).toHaveBeenCalledTimes(1);
    expect(trigger).toHaveBeenCalledWith(REEL_FINISH_TASK, { reelId: "r1", clientId: "c1", versionId: "v1", clipUrl: "https://files/clip.mp4", token: "t1" }, undefined);
  });
  it("starts nothing when a live run already holds the clip", async () => {
    m.claimFinish.mockResolvedValue(null);
    expect(await startReelFinish(args, deps)).toBe("busy");
    expect(trigger).not.toHaveBeenCalled();
  });
  it("fails the finish it claimed when the task cannot be started", async () => {
    trigger.mockRejectedValueOnce(new Error("trigger is down"));
    await expect(startReelFinish(args, deps)).rejects.toThrow("trigger is down");
    expect(m.failFinishIfLive).toHaveBeenCalledWith("v1", "t1", FINISH_FAILED);
  });
  it("runs on another machine size when the setting names one", async () => {
    process.env.REEL_FINISH_MACHINE = "small-2x";
    await startReelFinish(args, deps);
    expect(trigger).toHaveBeenCalledWith(REEL_FINISH_TASK, expect.anything(), { machine: "small-2x" });
  });
});

describe("Try again: finishing a reel's newest clip", () => {
  const press = () => startFinishOfNewest({ orgId: "o1", clientId: "c1", reelId: "r1" }, "retry", deps);
  it("a reel that is gone or another brand's is missing", async () => {
    m.getReel.mockResolvedValue(null);
    expect(await press()).toBe("missing");
  });
  it("a reel with no ready clip has nothing to finish", async () => {
    m.getReel.mockResolvedValue({ clips: [{ id: "g1", status: "failed" }] });
    expect(await press()).toBe("no-clip");
  });
  it("waits while a clip is being made", async () => {
    m.getReel.mockResolvedValue({ clips: [clip(), { id: "g2", status: "making" }] });
    expect(await press()).toBe("making");
    expect(m.claimFinish).not.toHaveBeenCalled();
  });
  it("finishes the newest ready clip, never an older one", async () => {
    m.getReel.mockResolvedValue({ clips: [clip({ id: "v1" }), clip({ id: "v2", videoUrl: "https://files/clip2.mp4", finish: { status: "failed" } })] });
    expect(await press()).toBe("started");
    expect(m.claimFinish).toHaveBeenCalledWith({ orgId: "o1", reelId: "r1", versionId: "v2" }, { redo: false });
    expect(trigger).toHaveBeenCalledWith(REEL_FINISH_TASK, expect.objectContaining({ versionId: "v2", clipUrl: "https://files/clip2.mp4" }), undefined);
  });
  it("does not make a finished reel again", async () => {
    m.getReel.mockResolvedValue({ clips: [clip({ finish: { status: "done" } })] });
    expect(await press()).toBe("done");
    expect(m.claimFinish).not.toHaveBeenCalled();
  });
  it("says so for a wide clip", async () => {
    m.getReel.mockResolvedValue({ clips: [clip({ shape: "16:9" })] });
    expect(await press()).toBe("wide");
  });
});

describe("Finish again: making a finished reel again in the reel's style (D734)", () => {
  const again = () => startFinishOfNewest({ orgId: "o1", clientId: "c1", reelId: "r1" }, "again", deps);
  const reel = (finish: Record<string, unknown> | null, finishSettings: unknown = SLAM, over: Record<string, unknown> = {}) => ({
    finishSettings, endWords: null, brand: { name: "DermDoc", hasLogo: true }, clips: [clip({ finish: finish && { end: null, ...finish }, ...over })],
  });

  it("a done finish made in another style is started again, keeping its file until the new one is made", async () => {
    m.getReel.mockResolvedValue(reel({ status: "done", madeWith: HIGHLIGHT }));
    expect(await again()).toBe("started");
    expect(m.claimFinish).toHaveBeenCalledWith({ orgId: "o1", reelId: "r1", versionId: "v1" }, { redo: true });
    expect(trigger).toHaveBeenCalledTimes(1);
  });
  it("a reel that already has this look is not made again", async () => {
    m.getReel.mockResolvedValue(reel({ status: "done", madeWith: SLAM }));
    expect(await again()).toBe("same");
    expect(m.claimFinish).not.toHaveBeenCalled();
    expect(trigger).not.toHaveBeenCalled();
  });
  it("the same style with another set of transition tiles is made again (D739)", async () => {
    m.getReel.mockResolvedValue(reel({ status: "done", madeWith: SLAM }, { captionStyle: "slam", transitions: ["flash", "whip"] }));
    expect(await again()).toBe("started");
    expect(m.claimFinish).toHaveBeenCalledWith(expect.anything(), { redo: true });
  });
  it("the same look on a reel whose transitions were never chosen is made again (D740)", async () => {
    m.getReel.mockResolvedValue(reel({ status: "done", madeWith: SLAM, owesTransitions: true }));
    expect(await again()).toBe("started");
    expect(m.claimFinish).toHaveBeenCalledWith(expect.anything(), { redo: true });
  });
  it("with every transition tile off, a reel that owes its transitions is still the same look", async () => {
    const off = { captionStyle: "slam", transitions: [] };
    m.getReel.mockResolvedValue(reel({ status: "done", madeWith: off, owesTransitions: true }, off));
    expect(await again()).toBe("same");
    expect(trigger).not.toHaveBeenCalled();
  });
  it("the same set of tiles in another order is the same look", async () => {
    m.getReel.mockResolvedValue(reel({ status: "done", madeWith: { captionStyle: "slam", transitions: ["dip", "zoom", "leak", "flash"] } }));
    expect(await again()).toBe("same");
    expect(trigger).not.toHaveBeenCalled();
  });
  it("waits while the reel is being finished", async () => {
    m.getReel.mockResolvedValue(reel({ status: "working", madeWith: HIGHLIGHT }));
    expect(await again()).toBe("busy");
    expect(m.claimFinish).not.toHaveBeenCalled();
  });
  it("a finish made before caption styles (nothing kept of how) is started", async () => {
    m.getReel.mockResolvedValue(reel({ status: "done", madeWith: null }, HIGHLIGHT));
    expect(await again()).toBe("started");
    expect(m.claimFinish).toHaveBeenCalledWith(expect.anything(), { redo: true });
  });
  it("two presses at once make one finish: the second finds the clip claimed", async () => {
    m.getReel.mockResolvedValue(reel({ status: "done", madeWith: HIGHLIGHT }));
    m.claimFinish.mockResolvedValueOnce("t1").mockResolvedValueOnce(null);
    expect(await Promise.all([again(), again()])).toEqual(["started", "busy"]);
    expect(trigger).toHaveBeenCalledTimes(1);
  });
  it("a finish that failed is started again too", async () => {
    m.getReel.mockResolvedValue(reel({ status: "failed", madeWith: null }));
    expect(await again()).toBe("started");
  });
  describe("the end card (D740)", () => {
    const LOOK = { ...SLAM, endCard: "over", useName: false };
    const withEnd = (end: unknown, over: Record<string, unknown> = {}) => ({ ...reel({ status: "done", madeWith: LOOK, end }, LOOK), ...over });
    it("a reel that waited for a logo is made again once its brand has one, and not before", async () => {
      m.getReel.mockResolvedValue(withEnd({ state: "waiting" }, { endWords: WORDS }));
      expect(await again()).toBe("started");
      expect(m.claimFinish).toHaveBeenCalledWith(expect.anything(), { redo: true });
      m.claimFinish.mockClear();
      m.getReel.mockResolvedValue(withEnd({ state: "waiting" }, { endWords: WORDS, brand: { name: "DermDoc", hasLogo: false } }));
      expect(await again()).toBe("same");
      expect(m.claimFinish).not.toHaveBeenCalled();
    });
    it("nothing changed is the same; another word is not", async () => {
      const made = { state: "made", words: WORDS, mark: "logo" };
      m.getReel.mockResolvedValue(withEnd(made, { endWords: WORDS }));
      expect(await again()).toBe("same");
      m.getReel.mockResolvedValue(withEnd(made, { endWords: { ...WORDS, button: "Try it" } }));
      expect(await again()).toBe("started");
    });
    it("a reel finished before end cards keeps its file, also when its brand has no logo", async () => {
      m.getReel.mockResolvedValue(withEnd(null, { brand: { name: "DermDoc", hasLogo: false } }));
      expect(await again()).toBe("same");
      expect(trigger).not.toHaveBeenCalled();
    });
  });
  it("never while a clip is being made, never a wide clip, never a reel that is gone", async () => {
    m.getReel.mockResolvedValue({ finishSettings: SLAM, clips: [clip({ finish: { status: "done", madeWith: HIGHLIGHT } }), { id: "g2", status: "making" }] });
    expect(await again()).toBe("making");
    m.getReel.mockResolvedValue(reel(null, SLAM, { shape: "16:9" }));
    expect(await again()).toBe("wide");
    m.getReel.mockResolvedValue(null);
    expect(await again()).toBe("missing");
    expect(m.claimFinish).not.toHaveBeenCalled();
  });
});
