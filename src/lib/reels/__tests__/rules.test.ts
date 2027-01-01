import { describe, expect, it } from "vitest";
import { REEL_STUCK_MS } from "../constants";
import { canEditShots, canRemoveShot, canTick, conceptsForProduct, ideaRoom, isReelBusy, isReelLive, latestClip, parseStories, reelGroup, reelStatusNow, sketchStatusNow, isReelFinishing, sameFinishSettings } from "../rules";
import type { ClipStatus, ReelClip, ReelStatus } from "../schema";
import { details, i1, i2, i3, night, skin } from "./fixtures";

describe("reel rules", () => {
  it("offers only switched-on concepts that suit the type; an empty list suits every type", () => {
    expect(conceptsForProduct([night, { ...night, id: "b", active: false }, { ...night, id: "c", productTypes: ["sunscreen"] },
      { ...night, id: "d", productTypes: [] }], "night cream").map((c) => c.id)).toEqual(["a", "d"]);
  });
  it("matches a product type whatever its capitals", () => {
    expect(conceptsForProduct([night], "Night Cream ")).toHaveLength(1);
  });
  it("reads stories one per line, trimmed, blanks dropped, first 5 only, each cut at 300", () => {
    expect(parseStories(" a \n\n b \n" + "c\n".repeat(9))).toHaveLength(5);
    expect(parseStories(" a \n\n b ")).toEqual(["a", "b"]);
    expect(parseStories("x".repeat(400))[0]).toHaveLength(300);
  });
  it("has room for as many ideas as there are different angles, up to 5", () => {
    expect(ideaRoom(details({ who: 3, concern: 3, moment: 3 }), skin.fields)).toEqual({ count: 5, short: null });
    expect(ideaRoom(details({ who: 1, concern: 1, moment: 2 }), skin.fields).count).toBe(2);
    expect(ideaRoom(details({ who: 2, concern: 0, moment: 2 }), skin.fields)).toMatchObject({ count: 0, short: { key: "concern" } });
  });
  it("ticks up to 3", () => {
    expect(canTick([i1, i2])).toBe(true);
    expect(canTick([i1, i2, i3])).toBe(false);
  });
  it("reads a sketch drawing for more than 10 minutes as failed", () => {
    expect(sketchStatusNow("drawing", "2026-12-22T10:00:00Z", Date.parse("2026-12-22T10:10:01Z"))).toBe("failed");
    expect(sketchStatusNow("drawing", "2026-12-22T10:00:00Z", Date.parse("2026-12-22T10:09:00Z"))).toBe("drawing");
    expect(sketchStatusNow("ready", "2026-12-22T10:00:00Z", Date.parse("2026-12-22T12:00:00Z"))).toBe("ready");
  });
  it("reads a reel being written or drawn for more than 15 minutes as failed", () => {
    const at = "2026-12-22T10:00:00Z";
    expect(REEL_STUCK_MS).toBe(900_000);
    expect(reelStatusNow("drawing", at, Date.parse("2026-12-22T10:15:01Z"))).toBe("failed");
    expect(reelStatusNow("writing", at, Date.parse("2026-12-22T10:15:01Z"))).toBe("failed");
    expect(reelStatusNow("drawing", at, Date.parse("2026-12-22T10:14:00Z"))).toBe("drawing");
    expect(reelStatusNow("ready", at, Date.parse("2026-12-22T12:00:00Z"))).toBe("ready");
  });
  it("groups reels by who they wait for", () => {
    expect(["writing", "drawing", "ready", "failed"].map((s) => reelGroup({ status: s as ReelStatus, clip: null })))
      .toEqual(["working", "working", "needs_you", "needs_you"]);
  });
  it("groups a reel by its clip too", () => {
    expect(reelGroup({ status: "ready", clip: "making" })).toBe("working");
    expect(reelGroup({ status: "ready", clip: "failed" })).toBe("needs_you");
    expect(reelGroup({ status: "ready", clip: "ready" })).toBe("done");
    expect(reelGroup({ status: "failed", clip: null })).toBe("needs_you");
    expect(reelGroup({ status: "ready", clip: null })).toBe("needs_you");
  });
  it("finds a reel's latest clip", () => {
    const clip = (id: string, status: ClipStatus) => ({ id, status }) as ReelClip;
    const clips = [clip("a", "ready"), clip("b", "ready"), clip("c", "failed")];
    expect(latestClip(clips)?.id).toBe("c");
    expect(latestClip([])).toBeNull();
  });
  it("counts a reel as busy while its board is live or a clip is being made", () => {
    expect(isReelBusy({ status: "ready", clips: [{ status: "making" }] })).toBe(true);
    expect(isReelBusy({ status: "drawing", clips: [] })).toBe(true);
    expect(isReelBusy({ status: "ready", clips: [{ status: "ready" }, { status: "failed" }] })).toBe(false);
  });
  it("counts a reel as live only while it is written or drawn", () => {
    expect((["writing", "drawing", "ready", "failed"] as ReelStatus[]).map((status) => isReelLive({ status }))).toEqual([true, true, false, false]);
  });
  it("lets shots be changed only on a ready board with no clip being made", () => {
    expect(canEditShots({ status: "ready", clips: [] })).toBe(true);
    expect(canEditShots({ status: "ready", clips: [{ status: "ready" }] })).toBe(true);
    for (const status of ["writing", "drawing", "failed"] as const) expect(canEditShots({ status, clips: [] })).toBe(false);
    expect(canEditShots({ status: "ready", clips: [{ status: "ready" }, { status: "making" }] })).toBe(false);
  });
  it("lets a shot be removed on a ready board and on one that needs a fix, never while it is drawn or a clip is made", () => {
    expect(canRemoveShot({ status: "ready", clips: [] })).toBe(true);
    expect(canRemoveShot({ status: "failed", clips: [] })).toBe(true);
    for (const status of ["writing", "drawing"] as const) expect(canRemoveShot({ status, clips: [] })).toBe(false);
    expect(canRemoveShot({ status: "failed", clips: [{ status: "making" }] })).toBe(false);
  });
});

describe("the same finish settings (D739)", () => {
  const s = (captionStyle: "slam" | "none", transitions: ("flash" | "dip" | "zoom")[]) => ({ captionStyle, transitions });
  it("are the same whatever order the transitions are in", () => expect(sameFinishSettings(s("slam", ["dip", "flash"]), s("slam", ["flash", "dip"]))).toBe(true));
  it("differ by caption style", () => expect(sameFinishSettings(s("slam", ["dip"]), s("none", ["dip"]))).toBe(false));
  it("differ by the set of transitions", () => {
    expect(sameFinishSettings(s("slam", ["dip"]), s("slam", ["dip", "zoom"]))).toBe(false);
    expect(sameFinishSettings(s("slam", ["dip", "flash"]), s("slam", ["dip", "zoom"]))).toBe(false);
    expect(sameFinishSettings(s("slam", []), s("slam", []))).toBe(true);
  });
});

describe("a reel that is being finished (D728)", () => {
  it("is working while its clip is finished", () => expect(reelGroup({ status: "ready", clip: "ready", finish: "working" })).toBe("working"));
  it("needs you when its finish failed", () => expect(reelGroup({ status: "ready", clip: "ready", finish: "failed" })).toBe("needs_you"));
  it("is done once it is finished", () => expect(reelGroup({ status: "ready", clip: "ready", finish: "done" })).toBe("done"));
  it("is done with a ready clip and no finish, as before", () => expect(reelGroup({ status: "ready", clip: "ready", finish: null })).toBe("done"));
  it("is working while a clip is made again, whatever the older finish says", () => expect(reelGroup({ status: "ready", clip: "making", finish: "failed" })).toBe("working"));
  it("still needs you for a failed clip", () => expect(reelGroup({ status: "ready", clip: "failed", finish: null })).toBe("needs_you"));
  it("knows a board whose newest clip is being finished", () => {
    const clip = (status: "ready" | "making" | "failed", finish: "working" | "done" | null) => ({ status, finish: finish ? { status: finish } : null });
    expect(isReelFinishing({ clips: [clip("ready", "done"), clip("ready", "working")] })).toBe(true);
    expect(isReelFinishing({ clips: [clip("ready", "working"), clip("ready", "done")] })).toBe(false);
    expect(isReelFinishing({ clips: [clip("ready", "working"), clip("making", null)] })).toBe(false);
    expect(isReelFinishing({ clips: [] })).toBe(false);
    // Make it again that failed: the board still shows the ready clip being finished, so it still counts.
    expect(isReelFinishing({ clips: [clip("ready", "working"), clip("failed", null)] })).toBe(true);
    expect(isReelFinishing({ clips: [clip("ready", "working"), clip("ready", "done"), clip("failed", null)] })).toBe(false);
  });
});
