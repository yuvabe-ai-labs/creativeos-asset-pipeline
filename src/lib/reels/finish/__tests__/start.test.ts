import { describe, expect, it, vi, beforeEach } from "vitest";

const m = vi.hoisted(() => ({
  claimFinish: vi.fn(async (): Promise<string | null> => "t1"),
  failFinishIfLive: vi.fn(async () => undefined),
  getReel: vi.fn(async (): Promise<unknown> => null),
  getReelFinishSettings: vi.fn(async () => ({ captionsOff: false })),
  setReelCaptions: vi.fn(async () => undefined),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/db/reel-finishes", () => ({ claimFinish: m.claimFinish, failFinishIfLive: m.failFinishIfLive, getReelFinishSettings: m.getReelFinishSettings, setReelCaptions: m.setReelCaptions }));
vi.mock("@/lib/db/reels", () => ({ getReel: m.getReel }));

import { FINISH_FAILED, REEL_FINISH_TASK } from "../../constants";
import { startFinishOfNewest, startReelFinish } from "../start";

const args = { orgId: "o1", clientId: "c1", reelId: "r1", versionId: "v1", clipUrl: "https://files/clip.mp4", shape: "9:16" as const };
const trigger = vi.fn(async () => ({ id: "run-1" }));
const deps = { trigger: trigger as never };
const clip = (over: Record<string, unknown> = {}) => ({ id: "v1", status: "ready", shape: "9:16", videoUrl: "https://files/clip.mp4", finish: null, ...over });

beforeEach(() => { vi.clearAllMocks(); m.claimFinish.mockResolvedValue("t1"); m.getReelFinishSettings.mockResolvedValue({ captionsOff: false }); delete process.env.REEL_FINISH_MACHINE; });

describe("starting a clip's finish", () => {
  it("leaves a wide clip as it was made", async () => {
    expect(await startReelFinish({ ...args, shape: "16:9" }, deps)).toBe("wide");
    expect(m.claimFinish).not.toHaveBeenCalled();
    expect(trigger).not.toHaveBeenCalled();
  });
  it("claims the clip and starts one task with the claim's token", async () => {
    expect(await startReelFinish(args, deps)).toBe("started");
    expect(m.claimFinish).toHaveBeenCalledWith({ orgId: "o1", reelId: "r1", versionId: "v1" }, {});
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
    expect(m.claimFinish).toHaveBeenCalledWith({ orgId: "o1", reelId: "r1", versionId: "v2" }, {});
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

describe("the ways out of a stopped reel (D732)", () => {
  const press = (action: "retry" | "keep" | "captions-off" | "captions-on") => startFinishOfNewest({ orgId: "o1", clientId: "c1", reelId: "r1" }, action, deps);
  const reelWith = (finish: unknown, over: Record<string, unknown> = {}) => m.getReel.mockResolvedValue({ clips: [clip({ finish, ...over })] });
  const claimed = () => m.claimFinish.mock.calls[0] as unknown as [unknown, unknown];

  it("Try again is not a way out of a stop: it would stop again", async () => {
    reelWith({ status: "stopped" });
    expect(await press("retry")).toBe("stopped");
    expect(m.claimFinish).not.toHaveBeenCalled();
  });
  it("Keep it anyway finishes a stopped reel, and says it was kept", async () => {
    reelWith({ status: "stopped" });
    expect(await press("keep")).toBe("started");
    expect(claimed()[1]).toEqual({ kept: true });
    expect(m.setReelCaptions).not.toHaveBeenCalled();
  });
  it.each(["working", "done", "failed", null] as const)("there is nothing to keep on a reel that is %s", async (status) => {
    reelWith(status ? { status } : null);
    expect(await press("keep")).toBe("not-stopped");
    expect(m.claimFinish).not.toHaveBeenCalled();
  });
  it.each(["stopped", "done", "failed"] as const)("Turn captions off writes the setting, then runs a %s reel again", async (status) => {
    reelWith({ status });
    expect(await press("captions-off")).toBe("started");
    expect(m.setReelCaptions).toHaveBeenCalledWith("c1", "r1", true);
    expect(m.setReelCaptions.mock.invocationCallOrder[0]).toBeLessThan(m.claimFinish.mock.invocationCallOrder[0]);
    expect(claimed()[1]).toEqual({ redo: true });
  });
  it("captions that are already off are not turned off again", async () => {
    m.getReelFinishSettings.mockResolvedValue({ captionsOff: true });
    reelWith({ status: "done" });
    expect(await press("captions-off")).toBe("captions-off-already");
    expect(m.setReelCaptions).not.toHaveBeenCalled();
    expect(m.claimFinish).not.toHaveBeenCalled();
  });
  it("Turn captions on clears the setting and finishes the reel again", async () => {
    m.getReelFinishSettings.mockResolvedValue({ captionsOff: true });
    reelWith({ status: "done" });
    expect(await press("captions-on")).toBe("started");
    expect(m.setReelCaptions).toHaveBeenCalledWith("c1", "r1", false);
    expect(claimed()[1]).toEqual({ redo: true });
  });
  it("captions that are on are not turned on again", async () => {
    reelWith({ status: "done" });
    expect(await press("captions-on")).toBe("captions-on-already");
    expect(m.setReelCaptions).not.toHaveBeenCalled();
  });
  it("nothing changes while the reel is being finished, or for a wide clip", async () => {
    reelWith({ status: "working" });
    expect(await press("captions-off")).toBe("busy");
    reelWith(null, { shape: "16:9" });
    expect(await press("captions-off")).toBe("wide");
    expect(m.setReelCaptions).not.toHaveBeenCalled();
  });
  it("two presses at once start one run: the second finds the clip taken", async () => {
    reelWith({ status: "stopped" });
    m.claimFinish.mockResolvedValueOnce("t1").mockResolvedValueOnce(null);
    expect(await Promise.all([press("keep"), press("keep")])).toEqual(["started", "busy"]);
    expect(trigger).toHaveBeenCalledTimes(1);
  });
});
