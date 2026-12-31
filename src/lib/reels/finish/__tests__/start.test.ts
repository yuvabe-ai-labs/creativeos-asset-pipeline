import { describe, expect, it, vi, beforeEach } from "vitest";

const m = vi.hoisted(() => ({
  claimFinish: vi.fn(async (): Promise<string | null> => "t1"),
  failFinishIfLive: vi.fn(async () => undefined),
  getReel: vi.fn(async (): Promise<unknown> => null),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/db/reel-finishes", () => ({ claimFinish: m.claimFinish, failFinishIfLive: m.failFinishIfLive }));
vi.mock("@/lib/db/reels", () => ({ getReel: m.getReel }));

import { FINISH_FAILED, REEL_FINISH_TASK } from "../../constants";
import { startFinishOfNewest, startReelFinish } from "../start";

const args = { orgId: "o1", clientId: "c1", reelId: "r1", versionId: "v1", clipUrl: "https://files/clip.mp4", shape: "9:16" as const };
const trigger = vi.fn(async () => ({ id: "run-1" }));
const deps = { trigger: trigger as never };
const clip = (over: Record<string, unknown> = {}) => ({ id: "v1", status: "ready", shape: "9:16", videoUrl: "https://files/clip.mp4", finish: null, ...over });

beforeEach(() => { vi.clearAllMocks(); m.claimFinish.mockResolvedValue("t1"); delete process.env.REEL_FINISH_MACHINE; });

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

describe("Take them out of the captions (D732)", () => {
  const press = (action: "retry" | "trim") => startFinishOfNewest({ orgId: "o1", clientId: "c1", reelId: "r1" }, action, deps);
  const UM = { key: "not-in-script", text: 'The captions say "um", which is not in the script.' };
  const reelWith = (finish: unknown, over: Record<string, unknown> = {}) => m.getReel.mockResolvedValue({ clips: [clip({ finish, ...over })] });

  it("makes a finished reel again without the words that were found", async () => {
    reelWith({ status: "done", faults: [UM] });
    expect(await press("trim")).toBe("started");
    expect(m.claimFinish).toHaveBeenCalledWith({ orgId: "o1", reelId: "r1", versionId: "v1" }, { trimmed: true, redo: true });
  });
  it.each([
    ["a finished reel with nothing found", { status: "done", faults: [] }],
    ["a reel that could not be finished", { status: "failed", faults: [] }],
    ["a clip with no finish", null],
  ])("there is nothing to take out of %s", async (_name, finish) => {
    reelWith(finish);
    expect(await press("trim")).toBe("nothing-to-trim");
    expect(m.claimFinish).not.toHaveBeenCalled();
  });
  it("waits while the reel is being finished", async () => {
    reelWith({ status: "working", faults: [] });
    expect(await press("trim")).toBe("busy");
  });
  it("two presses at once start one run: the second finds the clip taken", async () => {
    reelWith({ status: "done", faults: [UM] });
    m.claimFinish.mockResolvedValueOnce("t1").mockResolvedValueOnce(null);
    expect(await Promise.all([press("trim"), press("trim")])).toEqual(["started", "busy"]);
    expect(trigger).toHaveBeenCalledTimes(1);
  });
});
