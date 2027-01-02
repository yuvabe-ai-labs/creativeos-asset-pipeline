import { describe, expect, it, vi, beforeEach } from "vitest";
import { i1, i2, night, product } from "../../__tests__/fixtures";

vi.mock("server-only", () => ({}));
const m = vi.hoisted(() => ({ insertReels: vi.fn(), setReelRunId: vi.fn(), setReelStatus: vi.fn(), claimReel: vi.fn() }));
vi.mock("@/lib/db/reels", () => ({ insertReels: m.insertReels, setReelRunId: m.setReelRunId, setReelStatus: m.setReelStatus, claimReel: m.claimReel }));
vi.mock("@trigger.dev/sdk", () => ({ tasks: { trigger: vi.fn() } }));

import { ReelBusyError, startDraw, startReels } from "../start";

const args = { orgId: "o1", clientId: "c1", userId: "u1", batchId: null as string | null, product, concept: night, ideas: [i1, i2] };

beforeEach(() => {
  for (const fn of Object.values(m)) fn.mockReset();
  m.insertReels.mockResolvedValue([{ id: "r1", token: "t1" }, { id: "r2", token: "t2" }]);
  m.setReelStatus.mockResolvedValue(undefined);
  m.setReelRunId.mockResolvedValue(undefined);
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("starting boards", () => {
  it("startReels inserts one reel per idea under one batch and triggers one task per reel", async () => {
    const trigger = vi.fn().mockImplementation(async (_id: string, p: { reelId: string }) => ({ id: `run-${p.reelId}` }));
    const out = await startReels(args, { trigger: trigger as never });
    expect(out.reelIds).toEqual(["r1", "r2"]);
    expect(out.batchId).toMatch(/^[0-9a-f-]{36}$/);
    expect(m.insertReels).toHaveBeenCalledWith({ orgId: "o1", clientId: "c1", userId: "u1", batchId: out.batchId, product, concept: night, ideas: [i1, i2] });
    expect(trigger.mock.calls).toEqual([
      ["template-reel-board", { reelId: "r1", clientId: "c1", userId: "u1", shotIds: "all", token: "t1" }, { ttl: "14m" }],
      ["template-reel-board", { reelId: "r2", clientId: "c1", userId: "u1", shotIds: "all", token: "t2" }, { ttl: "14m" }],
    ]);
    expect(m.setReelRunId.mock.calls).toEqual([["r1", "run-r1"], ["r2", "run-r2"]]);
  });
  it("startReels keeps the batch id it is given", async () => {
    const out = await startReels({ ...args, batchId: "b-existing" }, { trigger: vi.fn().mockResolvedValue({ id: "run" }) as never });
    expect(out.batchId).toBe("b-existing");
    expect(m.insertReels.mock.calls[0][0].batchId).toBe("b-existing");
  });
  it("leaves a reel whose board could not be started as needing a fix, and still starts the others", async () => {
    const trigger = vi.fn().mockRejectedValueOnce(new Error("no worker")).mockResolvedValueOnce({ id: "run-2" });
    const out = await startReels(args, { trigger: trigger as never });
    expect(out.reelIds).toEqual(["r1", "r2"]);
    expect(m.setReelStatus).toHaveBeenCalledWith("r1", "failed", "Could not start this board. Try again.");
    expect(m.setReelRunId).toHaveBeenCalledWith("r2", "run-2");
  });
  it("startDraw refuses a reel that is already drawing, and starts nothing", async () => {
    m.claimReel.mockResolvedValue(null);
    const trigger = vi.fn();
    await expect(startDraw({ clientId: "c1", reelId: "r1", userId: "u1", shotIds: "all" }, { trigger: trigger as never })).rejects.toBeInstanceOf(ReelBusyError);
    expect(trigger).not.toHaveBeenCalled();
  });
  it("startDraw takes the reel for drawing before its task starts", async () => {
    m.claimReel.mockResolvedValue("t9");
    const trigger = vi.fn().mockResolvedValue({ id: "run-1" });
    await startDraw({ clientId: "c1", reelId: "r1", userId: "u2", shotIds: ["s1"] }, { trigger: trigger as never });
    expect(m.claimReel).toHaveBeenCalledWith("c1", "r1", "drawing");
    // A run that waits longer than the reel may read "drawing" is never started: the reel can then be tried again without two runs.
    expect(trigger).toHaveBeenCalledWith("template-reel-board", { reelId: "r1", clientId: "c1", userId: "u2", shotIds: ["s1"], token: "t9" }, { ttl: "14m" });
    expect(m.setReelRunId).toHaveBeenCalledWith("r1", "run-1");
  });
  it("startDraw gives the reel back as needing a fix when its task cannot start", async () => {
    m.claimReel.mockResolvedValue("t9");
    await expect(startDraw({ clientId: "c1", reelId: "r1", userId: "u2", shotIds: "missing" }, { trigger: vi.fn().mockRejectedValue(new Error("x")) as never }))
      .rejects.toThrow("Could not start this board. Try again.");
    expect(m.setReelStatus).toHaveBeenCalledWith("r1", "failed", "Could not start this board. Try again.");
  });
  it("a started board stays started when only its run id could not be noted", async () => {
    m.claimReel.mockResolvedValue("t9");
    m.setReelRunId.mockRejectedValue(new Error("db blip"));
    await startDraw({ clientId: "c1", reelId: "r1", userId: "u2", shotIds: "all" }, { trigger: vi.fn().mockResolvedValue({ id: "run-1" }) as never });
    expect(m.setReelStatus).not.toHaveBeenCalled();
  });
  it("startDraw passes a note's changed words on to the task, and nothing when there is no note (D750)", async () => {
    m.claimReel.mockResolvedValue("tok");
    const trigger = vi.fn().mockResolvedValue({ id: "run-1" });
    const noted = { shotId: "s1", changed: ["movement" as const] };
    await startDraw({ clientId: "c1", reelId: "r1", userId: "u2", shotIds: ["s1"], noted }, { trigger: trigger as never });
    await startDraw({ clientId: "c1", reelId: "r1", userId: "u2", shotIds: ["s1"] }, { trigger: trigger as never });
    expect(trigger.mock.calls[0][1].noted).toEqual(noted);
    expect(trigger.mock.calls[1][1]).not.toHaveProperty("noted");
  });
});
