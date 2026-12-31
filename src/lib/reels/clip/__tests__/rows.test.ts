import { describe, expect, it } from "vitest";
import type { ReelVersionRow, ReelVideoRun } from "@/lib/db/types";
import { CLIP_FAILED, CLIP_PERSON_REFUSED, CLIP_STOPPED } from "../../constants";
import { clipErrorText, clipStateOf, readClipRecord, readClipSent, toReelClips } from "../rows";

const version = (n: number, over: Partial<ReelVersionRow> = {}): ReelVersionRow => ({
  id: `v${n}`, reel_id: "r1", inputs_used: { clip: { shape: "9:16", seconds: 12, avatar: null, skipped: [], pictures: [], shots: [] } },
  params_used: { durationSeconds: 12 }, model_used: "seedance", output: `https://x/clip${n}.mp4`, created_at: `2026-12-22T10:0${n}:00Z`, ...over,
});
const run = (status: ReelVideoRun["status"], over: Partial<ReelVideoRun> = {}): ReelVideoRun => ({
  id: "g1", reel_id: "r1", status, error: null, model_used: "seedance", params_snapshot: { durationSeconds: 8 },
  inputs_snapshot: { clip: { shape: "16:9", seconds: 8, avatar: { kind: "picture", url: "https://x/a.jpg" }, skipped: ["https://x/p.jpg"] } },
  version_id: null, created_at: "2026-12-22T10:30:00Z", ...over,
});

/** A minute after `run`'s start. */
const NOW = Date.parse("2026-12-22T10:31:00Z");
const START = Date.parse("2026-12-22T10:30:00Z");
const minutes = (n: number) => START + n * 60_000;

describe("a clip run stuck past CLIP_STUCK_MS", () => {
  it("reads as a failed clip that stopped at 71 minutes, and as making at 69", () => {
    expect(toReelClips([], run("running"), minutes(71))[0]).toMatchObject({ id: "g1", status: "failed", error: CLIP_STOPPED, version: null });
    expect(clipStateOf(run("running"), minutes(71))).toBe("failed");
    expect(toReelClips([], run("running"), minutes(69))[0]).toMatchObject({ status: "making", error: null });
    expect(clipStateOf(run("running"), minutes(69))).toBe("making");
  });
  it("never changes a finished run", () => {
    expect(clipStateOf(run("succeeded"), minutes(200))).toBe("ready");
    expect(toReelClips([version(1)], run("succeeded"), minutes(200))).toHaveLength(1);
  });
});

describe("toReelClips", () => {
  it("makes every version a ready clip, numbered from 1, and nothing more for a succeeded run", () => {
    const clips = toReelClips([version(1), version(2)], run("succeeded", { version_id: "v2" }), NOW);
    expect(clips.map((c) => [c.id, c.status, c.version, c.videoUrl, c.seconds])).toEqual([
      ["v1", "ready", 1, "https://x/clip1.mp4", 12], ["v2", "ready", 2, "https://x/clip2.mp4", 12]]);
  });
  it("adds a making clip, with no version number, for a running run", () => {
    const clips = toReelClips([version(1)], run("running"), NOW);
    expect(clips).toHaveLength(2);
    expect(clips[1]).toMatchObject({ id: "g1", status: "making", version: null, videoUrl: null, error: null, shape: "16:9", seconds: 8,
      avatar: { kind: "picture", url: "https://x/a.jpg" }, skipped: ["https://x/p.jpg"] });
  });
  it("adds a failed clip for a failed run, in plain words whatever the sweep wrote", () => {
    const clips = toReelClips([], run("failed", { error: "Generation timed out — no response from provider" }), NOW);
    expect(clips).toHaveLength(1);
    expect(clips[0]).toMatchObject({ status: "failed", error: CLIP_STOPPED, version: null });
  });
  it("keeps the person-refused sentence", () => {
    expect(toReelClips([], run("failed", { error: CLIP_PERSON_REFUSED }), NOW)[0].error).toBe(CLIP_PERSON_REFUSED);
  });
  it("gives no clips for no versions and no run", () => {
    expect(toReelClips([], null, NOW)).toEqual([]);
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
    expect(clipStateOf(run("running"), NOW)).toBe("making");
    expect(clipStateOf(run("succeeded"), NOW)).toBe("ready");
    expect(clipStateOf(run("failed"), NOW)).toBe("failed");
    expect(clipStateOf(null, NOW)).toBeNull();
  });
});

describe("a clip's finish, read with the clip", () => {
  const finish = (versionId: string, over: Record<string, unknown> = {}) => ({
    id: "f-" + versionId, org_id: "o1", reel_id: "r1", version_id: versionId, status: "done" as const, steps: [], words: [], output: "https://x/finished.mp4",
    error: null, faults: [], notes: [], trimmed: false, made_with: null, stressed: null, run_token: "t", created_at: "2026-12-22T10:05:00Z", updated_at: "2026-12-22T10:05:00Z", ...over,
  });
  it("each ready clip carries its own finish, and a clip with none has none", () => {
    const clips = toReelClips([version(1), version(2)], null, NOW, new Map([["v2", finish("v2")]]));
    expect(clips.map((c) => c.finish?.url ?? null)).toEqual([null, "https://x/finished.mp4"]);
    expect(clips[1].finish).toMatchObject({ status: "done", noVoice: false });
  });
  it("a clip being made or failed has no finish", () => {
    expect(toReelClips([version(1)], run("running"), NOW, new Map([["v1", finish("v1")]])).map((c) => c.finish === null)).toEqual([false, true]);
  });
  it("works as before when no finishes are given", () => {
    expect(toReelClips([version(1)], null, NOW)[0].finish).toBeNull();
  });
});

describe("readClipSent", () => {
  const clip = { shape: "9:16", seconds: 12, skipped: [], pictures: ["https://x/p1.avif", "https://x/p2.jpg"], shots: [] };
  it("reads the prompt and the pictures as sent, the avatar last", () => {
    const sent = readClipSent({ prompt: "Image 1 shows…", referenceUrls: ["https://x/p1.jpg", "https://x/p2.jpg", "https://x/a.png"],
      clip: { ...clip, avatar: { kind: "picture", url: "https://x/a.png" } } });
    expect(sent).toEqual({ prompt: "Image 1 shows…", pictures: ["https://x/p1.jpg", "https://x/p2.jpg", "https://x/a.png"], avatarAt: 2 });
  });
  it("marks no avatar when the clip had none", () => {
    expect(readClipSent({ prompt: "p", referenceUrls: ["https://x/p1.jpg"], clip: { ...clip, avatar: null } })?.avatarAt).toBeNull();
  });
  it("reads a clip sent with words alone", () => {
    expect(readClipSent({ prompt: "p", clip: { ...clip, avatar: null } })).toEqual({ prompt: "p", pictures: [], avatarAt: null });
  });
  it("gives null with no prompt kept", () => {
    expect(readClipSent({ clip })).toBeNull();
    expect(readClipSent({ prompt: "  ", clip })).toBeNull();
    expect(readClipSent(null)).toBeNull();
  });
});

describe("toReelClips carries what each clip was sent", () => {
  it("on a ready clip from inputs_used, on a failed one from inputs_snapshot, and null when nothing was kept", () => {
    const v = version(1, { inputs_used: { prompt: "ready words", referenceUrls: ["https://x/p.jpg"], clip: { shape: "9:16", seconds: 12, avatar: null, skipped: [], pictures: [], shots: [] } } });
    const failedRun = run("failed", { inputs_snapshot: { prompt: "failed words", referenceUrls: [], clip: { shape: "9:16", seconds: 8, avatar: null, skipped: [] } } });
    const [ready, old, failed] = toReelClips([v, version(2)], failedRun, NOW);
    expect(ready.sent).toEqual({ prompt: "ready words", pictures: ["https://x/p.jpg"], avatarAt: null });
    expect(old.sent).toBeNull();
    expect(failed.sent?.prompt).toBe("failed words");
  });
});
