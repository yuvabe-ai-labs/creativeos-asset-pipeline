import { describe, expect, it } from "vitest";
import type { ReelVersionRow, ReelVideoRun } from "@/lib/db/types";
import { CLIP_FAILED, CLIP_PERSON_REFUSED, CLIP_SHEET_REFUSED, CLIP_STOPPED } from "../../constants";
import { clipErrorText, clipStateOf, readClipRecord, readClipSent, readClipSheet, readClipSteps, toReelClips } from "../rows";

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
    expect(clipErrorText(CLIP_SHEET_REFUSED)).toBe(CLIP_SHEET_REFUSED);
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
    expect(sent).toEqual({ prompt: "Image 1 shows…", pictures: ["https://x/p1.jpg", "https://x/p2.jpg", "https://x/a.png"], avatarAt: 2, writer: null, sheetAt: null, sheetMiss: null });
  });
  it("marks no avatar when the clip had none", () => {
    expect(readClipSent({ prompt: "p", referenceUrls: ["https://x/p1.jpg"], clip: { ...clip, avatar: null } })?.avatarAt).toBeNull();
  });
  it("reads a clip sent with words alone", () => {
    expect(readClipSent({ prompt: "p", clip: { ...clip, avatar: null } })).toEqual({ prompt: "p", pictures: [], avatarAt: null, writer: null, sheetAt: null, sheetMiss: null });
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
    expect(ready.sent).toEqual({ prompt: "ready words", pictures: ["https://x/p.jpg"], avatarAt: null, writer: null, sheetAt: null, sheetMiss: null });
    expect(old.sent).toBeNull();
    expect(failed.sent?.prompt).toBe("failed words");
  });
});

// D744 — a Seedance clip's prompt is rewritten first: the run keeps the steps and who wrote the prompt.
describe("readClipSteps", () => {
  it("reads the steps kept", () => {
    const steps = [{ key: "prompt", result: "In Seedance's own form" }, { key: "clip", result: null }];
    expect(readClipSteps({ steps })).toEqual(steps);
  });
  it("drops an entry it does not know", () => {
    expect(readClipSteps({ steps: [{ key: "prompt", result: null }, { key: "render", result: null }, "x", { key: "clip", result: 3 }] })).toEqual([{ key: "prompt", result: null }]);
  });
  it("gives none for anything that is not a list", () => {
    for (const v of [undefined, null, {}, { steps: "x" }, "x"]) expect(readClipSteps(v)).toEqual([]);
  });
});

describe("who wrote the prompt that was sent", () => {
  const clip = { shape: "9:16", seconds: 8, avatar: null, skipped: [], pictures: [] };
  const kept = (outcome: string) => ({ clip, prompt: "SENT", referenceUrls: [], rewrite: { outcome, builderPrompt: "THE BUILDER'S OWN WORDS" } });
  it("the rewrite when it was used, the app's own when it was not", () => {
    expect(readClipSent(kept("used"))?.writer).toBe("rewrite");
    expect(readClipSent(kept("refused"))?.writer).toBe("own");
    expect(readClipSent(kept("failed"))?.writer).toBe("own");
  });
  it("nobody is named for a clip made before prompts were rewritten", () => {
    expect(readClipSent({ clip, prompt: "SENT", referenceUrls: [] })?.writer).toBeNull();
    expect(readClipSent({ clip, prompt: "SENT", rewrite: "x" })?.writer).toBeNull();
    expect(readClipSent({ clip, prompt: "SENT", rewrite: { outcome: "maybe" } })?.writer).toBeNull();
  });
  it("a clip being made carries its steps; a ready or failed one carries none", () => {
    const steps = [{ key: "prompt", result: null }];
    expect(toReelClips([], run("running", { inputs_snapshot: { ...kept("used"), steps } }), NOW)[0].steps).toEqual(steps);
    expect(toReelClips([], run("running"), NOW)[0].steps).toEqual([]);
    expect(toReelClips([], run("failed", { inputs_snapshot: { ...kept("refused"), steps } }), NOW)[0].steps).toEqual([]);
    expect(toReelClips([version(1, { inputs_used: { ...kept("used"), steps } })], null, NOW)[0].steps).toEqual([]);
  });
  it("the builder's prompt of a rewritten clip is never handed out", () => {
    const clips = toReelClips([version(1, { inputs_used: kept("used") })], run("running", { inputs_snapshot: kept("used") }), NOW);
    expect(clips).toHaveLength(2);
    expect(JSON.stringify(clips)).not.toContain("THE BUILDER'S OWN WORDS");
    expect(JSON.stringify(clips)).toContain("SENT");
  });
});

// D745 — the storyboard sheet a clip was (or was not) sent, kept under `sheet` beside the prompt.
describe("a clip's storyboard sheet", () => {
  const clip = { shape: "9:16", seconds: 12, avatar: null, skipped: [], pictures: [], shots: [] };
  const withAvatar = { ...clip, avatar: { kind: "picture", url: "av" } };
  it("a clip sent with a sheet: the sheet is picture 1, the avatar still the last", () => {
    expect(readClipSent({ prompt: "p", referenceUrls: ["s", "a", "av"], clip: withAvatar, sheet: { sent: true } }))
      .toMatchObject({ sheetAt: 0, sheetMiss: null, avatarAt: 2 });
  });
  it("a clip whose sheet was not sent keeps why", () => {
    expect(readClipSent({ prompt: "p", referenceUrls: ["a"], clip, sheet: { sent: false, miss: "missing" } }))
      .toMatchObject({ sheetAt: null, sheetMiss: "missing" });
  });
  it("a clip made before D745 has neither", () => {
    expect(readClipSent({ prompt: "p", referenceUrls: ["a"], clip })).toMatchObject({ sheetAt: null, sheetMiss: null });
    expect(readClipSheet({ prompt: "p", referenceUrls: ["a"], clip })).toBeNull();
  });
  it("a sheet record of the wrong shape, or an unknown reason, reads as none", () => {
    const wrong = [null, "x", [], {}, { sent: "true" }, { sent: false }, { sent: false, miss: 3 }, { sent: false, miss: "lost" }, { sent: false, miss: "toString" }];
    for (const sheet of wrong) {
      expect(readClipSheet({ sheet })).toBeNull();
      expect(readClipSent({ prompt: "p", referenceUrls: ["a"], clip, sheet })).toMatchObject({ sheetAt: null, sheetMiss: null });
    }
    expect(readClipSheet(null)).toBeNull();
  });
  it("a sheet marked sent with no pictures reads as none", () => {
    expect(readClipSent({ prompt: "p", referenceUrls: [], clip, sheet: { sent: true } })).toMatchObject({ sheetAt: null, sheetMiss: null });
    expect(readClipSent({ prompt: "p", clip, sheet: { sent: true } })).toMatchObject({ sheetAt: null, sheetMiss: null });
  });
});
