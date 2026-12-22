import { describe, expect, it } from "vitest";
import type { ReelVersionRow, ReelVideoRun } from "@/lib/db/types";
import { CLIP_FAILED, CLIP_PERSON_REFUSED, CLIP_STOPPED } from "../../constants";
import { clipErrorText, clipStateOf, readClipRecord, toReelClips } from "../rows";

const version = (n: number, over: Partial<ReelVersionRow> = {}): ReelVersionRow => ({
  id: `v${n}`, reel_id: "r1", inputs_used: { clip: { shape: "9:16", seconds: 12, avatar: null, skipped: [], pictures: [], shots: [] } },
  params_used: { durationSeconds: 12 }, model_used: "seedance", output: `https://x/clip${n}.mp4`, created_at: `2026-12-22T10:0${n}:00Z`, ...over,
});
const run = (status: ReelVideoRun["status"], over: Partial<ReelVideoRun> = {}): ReelVideoRun => ({
  id: "g1", reel_id: "r1", status, error: null, model_used: "seedance", params_snapshot: { durationSeconds: 8 },
  inputs_snapshot: { clip: { shape: "16:9", seconds: 8, avatar: { kind: "picture", url: "https://x/a.jpg" }, skipped: ["https://x/p.jpg"] } },
  version_id: null, created_at: "2026-12-22T10:30:00Z", ...over,
});

describe("toReelClips", () => {
  it("makes every version a ready clip, numbered from 1, and nothing more for a succeeded run", () => {
    const clips = toReelClips([version(1), version(2)], run("succeeded", { version_id: "v2" }));
    expect(clips.map((c) => [c.id, c.status, c.version, c.videoUrl, c.seconds])).toEqual([
      ["v1", "ready", 1, "https://x/clip1.mp4", 12], ["v2", "ready", 2, "https://x/clip2.mp4", 12]]);
  });
  it("adds a making clip, with no version number, for a running run", () => {
    const clips = toReelClips([version(1)], run("running"));
    expect(clips).toHaveLength(2);
    expect(clips[1]).toMatchObject({ id: "g1", status: "making", version: null, videoUrl: null, error: null, shape: "16:9", seconds: 8,
      avatar: { kind: "picture", url: "https://x/a.jpg" }, skipped: ["https://x/p.jpg"] });
  });
  it("adds a failed clip for a failed run, in plain words whatever the sweep wrote", () => {
    const clips = toReelClips([], run("failed", { error: "Generation timed out — no response from provider" }));
    expect(clips).toHaveLength(1);
    expect(clips[0]).toMatchObject({ status: "failed", error: CLIP_STOPPED, version: null });
  });
  it("keeps the person-refused sentence", () => {
    expect(toReelClips([], run("failed", { error: CLIP_PERSON_REFUSED }))[0].error).toBe(CLIP_PERSON_REFUSED);
  });
  it("gives no clips for no versions and no run", () => {
    expect(toReelClips([], null)).toEqual([]);
  });
});

describe("clipErrorText", () => {
  it("keeps one of the three sentences and turns anything else into CLIP_STOPPED", () => {
    expect([CLIP_STOPPED, CLIP_FAILED, CLIP_PERSON_REFUSED].map(clipErrorText)).toEqual([CLIP_STOPPED, CLIP_FAILED, CLIP_PERSON_REFUSED]);
    expect(clipErrorText("boom")).toBe(CLIP_STOPPED);
    expect(clipErrorText(null)).toBe(CLIP_STOPPED);
  });
});

describe("readClipRecord", () => {
  it("reads a good record", () => {
    expect(readClipRecord({ clip: { shape: "16:9", seconds: 8, avatar: { kind: "avatar", avatarId: "a1", url: "https://x/a.jpg" },
      skipped: ["u"], pictures: ["p"], shots: [] } })).toEqual({ shape: "16:9", seconds: 8,
      avatar: { kind: "avatar", avatarId: "a1", url: "https://x/a.jpg" }, skipped: ["u"], pictures: ["p"], shots: [] });
  });
  it("reads a wrong shape loosely: no avatar, nothing skipped", () => {
    const record = readClipRecord({ clip: { shape: "4:3", seconds: "x", avatar: { kind: "nope" }, skipped: "u", pictures: 3 } });
    expect(record).toMatchObject({ shape: "9:16", seconds: 0, avatar: null, skipped: [], pictures: [], shots: [] });
  });
  it("gives null when there is no clip record", () => {
    expect(readClipRecord(null)).toBeNull();
    expect(readClipRecord({})).toBeNull();
    expect(readClipRecord({ clip: "x" })).toBeNull();
  });
});

describe("clipStateOf", () => {
  it("maps a run's status to a clip's", () => {
    expect(clipStateOf(run("running"))).toBe("making");
    expect(clipStateOf(run("succeeded"))).toBe("ready");
    expect(clipStateOf(run("failed"))).toBe("failed");
    expect(clipStateOf(null)).toBeNull();
  });
});
