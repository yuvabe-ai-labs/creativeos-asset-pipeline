import { describe, expect, it } from "vitest";
import { SEEDANCE_MODEL_ID } from "@/lib/ai-models/model-ids";
import { reel } from "@/lib/reels/__tests__/fixtures";
import type { ReelClip } from "@/lib/reels/schema";
import { clipView } from "../use-clip-view";

const clip = (over: Partial<ReelClip>): ReelClip => ({
  id: "v1", status: "ready", error: null, modelId: SEEDANCE_MODEL_ID, shape: "9:16", seconds: 18, videoUrl: "https://x/v1.mp4",
  avatar: null, skipped: [], version: 1, finish: null, createdAt: "2026-12-22T10:00:00.000Z", ...over,
});
const v1 = clip({});
const v2 = clip({ id: "v2", version: 2, videoUrl: "https://x/v2.mp4" });
const making = clip({ id: "run-3", status: "making", videoUrl: null, version: null });
const failed = clip({ id: "run-2", status: "failed", error: "Could not make this clip.", videoUrl: null, version: null });

describe("clipView", () => {
  it("while a third clip is made: making, showing the newest ready one, two ready", () => {
    const view = clipView(reel({ clips: [v1, v2, making] }), null);
    expect(view.state).toBe("making");
    expect(view.shown?.id).toBe("v2");
    expect(view.newest?.id).toBe("run-3");
    expect(view.ready).toHaveLength(2);
  });
  it("with a failed newest and one ready: failed, showing the ready one", () => {
    const view = clipView(reel({ clips: [v1, failed] }), null);
    expect(view.state).toBe("failed");
    expect(view.shown?.id).toBe("v1");
    expect(view.canStep).toEqual({ earlier: false, later: false });
  });
  it("with only a failed clip: failed, nothing shown", () => {
    const view = clipView(reel({ clips: [failed] }), null);
    expect(view.state).toBe("failed");
    expect(view.shown).toBeNull();
  });
  it("opens on the newest ready clip, which can step only earlier", () => {
    const view = clipView(reel({ clips: [v1, v2] }), null);
    expect(view.state).toBe("ready");
    expect(view.shown?.id).toBe("v2");
    expect(view.canStep).toEqual({ earlier: true, later: false });
  });
  it("a viewed v1 shows v1, which can step only later", () => {
    const view = clipView(reel({ clips: [v1, v2] }), "v1");
    expect(view.shown?.id).toBe("v1");
    expect(view.canStep).toEqual({ earlier: false, later: true });
  });
  it("a viewed id that is not a ready clip falls back to the newest ready one", () => {
    expect(clipView(reel({ clips: [v1, v2] }), "gone").shown?.id).toBe("v2");
  });
  describe("the finished reel", () => {
    const fin = (over: Partial<NonNullable<ReelClip["finish"]>>): ReelClip["finish"] => ({ status: "done", url: "https://x/v2-finished.mp4", steps: [], error: null, noVoice: false, captionsOff: false, faults: [], notes: [], kept: false, ...over });
    it("plays the finished file once the finish is done, and the clip as made when asked", () => {
      const view = clipView(reel({ clips: [v1, { ...v2, finish: fin({}) }] }), null);
      expect(view.finish?.status).toBe("done");
      expect(view.playUrl(false)).toBe("https://x/v2-finished.mp4");
      expect(view.playUrl(true)).toBe("https://x/v2.mp4");
    });
    it("plays the clip as made while the finish is working, failed, or found no voice", () => {
      for (const finish of [fin({ status: "working", url: null }), fin({ status: "failed", url: null, error: "x" }), fin({ url: null, noVoice: true })]) {
        expect(clipView(reel({ clips: [{ ...v2, finish }] }), null).playUrl(false)).toBe("https://x/v2.mp4");
      }
    });
    it("knows the shown clip is the newest ready one, and that a stepped-to older one is not", () => {
      const r = reel({ clips: [{ ...v1, finish: fin({ status: "failed", url: null }) }, v2, failed] });
      expect(clipView(r, null).isNewest).toBe(true);
      const older = clipView(r, "v1");
      expect(older.isNewest).toBe(false);
      expect(older.finish?.status).toBe("failed");
    });
    it("has nothing to play and no finish with no ready clip", () => {
      const view = clipView(reel({ clips: [failed] }), null);
      expect(view.playUrl(false)).toBeNull();
      expect(view.finish).toBeNull();
      expect(view.isNewest).toBe(false);
    });
  });
});
