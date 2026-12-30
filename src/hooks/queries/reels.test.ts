import { describe, it, expect } from "vitest";
import { reel, shot } from "@/lib/reels/__tests__/fixtures";
import { HAPPY_WAN_MODEL_ID, HAPPY_WAN_PRIME_MODEL_ID, SEEDANCE_MODEL_ID } from "@/lib/ai-models/model-ids";
import type { VideoModels } from "@/lib/ai-models/model-lists";
import type { ReelClip } from "@/lib/reels/schema";
import { clipModelsFrom, reelsPollMs, REELS_POLL_MS, withShotOrder, withShotText } from "./reels";

describe("reelsPollMs", () => {
  it("looks again only while a reel is being written or drawn", () => {
    expect(reelsPollMs(undefined)).toBe(false);
    expect(reelsPollMs([reel({ status: "ready" }), reel({ status: "failed" })])).toBe(false);
    expect(reelsPollMs([reel({ status: "ready" }), reel({ status: "drawing" })])).toBe(REELS_POLL_MS);
    expect(reelsPollMs([reel({ status: "writing" })])).toBe(REELS_POLL_MS);
  });
});

describe("reelsPollMs with clips", () => {
  const clip = (status: ReelClip["status"]) => ({ id: "c", status } as ReelClip);
  it("looks again while a clip is being made, on a board or a list row", () => {
    expect(reelsPollMs([reel({ status: "ready", clips: [clip("making")] })])).toBe(REELS_POLL_MS);
    expect(reelsPollMs([reel({ status: "ready", clips: [clip("ready"), clip("failed")] })])).toBe(false);
    expect(reelsPollMs([{ status: "ready", clip: "making" }])).toBe(REELS_POLL_MS);
    expect(reelsPollMs([{ status: "ready", clip: "ready" }, { status: "ready", clip: null }])).toBe(false);
  });
});

describe("reelsPollMs while a reel is finished", () => {
  const clip = (status: ReelClip["status"], finish: "working" | "done" | "failed" | null) => ({ id: "c", status, finish: finish ? { status: finish } : null } as ReelClip);
  it("looks again while the newest clip is being finished, on a board or a list row", () => {
    expect(reelsPollMs([reel({ status: "ready", clips: [clip("ready", "working")] })])).toBe(REELS_POLL_MS);
    expect(reelsPollMs([{ status: "ready", clip: "ready", finish: "working" }])).toBe(REELS_POLL_MS);
  });
  it("stops once every finish is done or has failed", () => {
    expect(reelsPollMs([reel({ status: "ready", clips: [clip("ready", "done")] }), reel({ status: "ready", clips: [clip("ready", "failed")] })])).toBe(false);
    expect(reelsPollMs([{ status: "ready", clip: "ready", finish: "done" }, { status: "ready", clip: "ready", finish: null }])).toBe(false);
  });
  it("an older version left unfinished never keeps the page asking", () => {
    expect(reelsPollMs([reel({ status: "ready", clips: [clip("ready", "working"), clip("ready", "done")] })])).toBe(false);
  });
});

describe("clipModelsFrom", () => {
  const spec = (id: string, ratioName: string, options: string[], duration?: { min: number; max: number }) => ({
    id, label: `Label ${id}`, maxDurationSeconds: 15,
    params: [
      { name: ratioName, constraints: { type: "select", options } },
      ...(duration ? [{ name: "duration", constraints: { type: "slider", ...duration } }] : []),
    ],
  });
  const models = { all: [
    spec("other:model", "ratio", ["9:16"]),
    spec(HAPPY_WAN_PRIME_MODEL_ID, "aspect_ratio", ["16:9", "1:1"], { min: 3, max: 10 }),
    spec(SEEDANCE_MODEL_ID, "ratio", ["16:9", "9:16", "adaptive"], { min: 4, max: 15 }),
  ] } as unknown as VideoModels;

  it("keeps the three clip models, in clip order, with their seconds and shapes", () => {
    const out = clipModelsFrom(models);
    expect(out.map((m) => m.id)).toEqual([SEEDANCE_MODEL_ID, HAPPY_WAN_PRIME_MODEL_ID]);
    expect(out[0]).toMatchObject({ label: `Label ${SEEDANCE_MODEL_ID}`, limits: { min: 4, max: 15 }, shapes: ["9:16", "16:9"] });
    expect(out[1].limits).toEqual({ min: 3, max: 10 });
    expect(out[1].shapes).toEqual(["16:9"]);
  });
  it("falls back to one to the longest clip when the row has no slider", () => {
    const out = clipModelsFrom({ all: [spec(HAPPY_WAN_MODEL_ID, "aspect_ratio", ["9:16"])] } as unknown as VideoModels);
    expect(out[0].limits).toEqual({ min: 1, max: 15 });
  });
});

describe("withShotText", () => {
  const a = reel({ id: "a", shots: [shot(1), shot(2)] });
  const b = reel({ id: "b", shots: [shot(1)] });

  it("changes one word of one shot of one reel, and nothing else", () => {
    const next = withShotText([a, b], { reelId: "a", shotId: "shot-2", key: "line", value: "New line" });
    expect(next[0].shots[1].text.line).toBe("New line");
    expect(next[0].shots[0]).toBe(a.shots[0]);
    expect(next[1]).toBe(b);
    expect(a.shots[1].text.line).toBe("Line 2");
  });
  it("gives the same page back when nothing changes or the shot is not there", () => {
    const page = [a, b];
    expect(withShotText(page, { reelId: "a", shotId: "shot-2", key: "line", value: "Line 2" })).toBe(page);
    expect(withShotText(page, { reelId: "b", shotId: "shot-2", key: "line", value: "x" })).toBe(page);
    expect(withShotText(page, { reelId: "z", shotId: "shot-1", key: "seconds", value: 4 })).toBe(page);
  });
});

describe("withShotOrder", () => {
  const a = reel({ id: "a", shots: [shot(1), shot(2), shot(3)] });
  const b = reel({ id: "b", shots: [shot(1)] });

  it("puts the shots in the order given and numbers positions from 0", () => {
    const next = withShotOrder([a, b], "a", ["shot-3", "shot-1", "shot-2"]);
    expect(next[0].shots.map((s) => s.id)).toEqual(["shot-3", "shot-1", "shot-2"]);
    expect(next[0].shots.map((s) => s.position)).toEqual([0, 1, 2]);
    expect(next[1]).toBe(b);
  });
  it("drops a shot the order leaves out and renumbers", () => {
    const next = withShotOrder([a, b], "a", ["shot-1", "shot-3"]);
    expect(next[0].shots.map((s) => [s.id, s.position])).toEqual([["shot-1", 0], ["shot-3", 1]]);
  });
  it("gives the same array back when nothing would change or the order is not valid", () => {
    const page = [a, b];
    expect(withShotOrder(page, "a", ["shot-1", "shot-2", "shot-3"])).toBe(page);
    expect(withShotOrder(page, "a", [])).toBe(page);
    expect(withShotOrder(page, "a", ["shot-1", "shot-1"])).toBe(page);
    expect(withShotOrder(page, "a", ["shot-1", "shot-9"])).toBe(page);
    expect(withShotOrder(page, "z", ["shot-1"])).toBe(page);
  });
});
