import { describe, expect, it } from "vitest";
import type { ReelFinishRow } from "@/lib/db/types";
import { FINISH_FAILED } from "../../constants";
import { toClipFinish } from "../rows";

const NOW = Date.parse("2026-12-30T10:00:00Z");
const row = (over: Partial<ReelFinishRow> = {}): ReelFinishRow => ({
  id: "f1", org_id: "o1", reel_id: "r1", version_id: "v1", status: "working", steps: [], words: null, output: null, error: null,
  faults: [], notes: [], kept: false, as_made: null,
  run_token: "t1", created_at: "2026-12-30T09:59:00Z", updated_at: "2026-12-30T09:59:00Z", ...over,
});

describe("a clip's finish, as the board reads it", () => {
  it("a clip with no row has no finish", () => expect(toClipFinish(undefined, NOW)).toBeNull());
  it("a finished clip gives its file", () => {
    expect(toClipFinish(row({ status: "done", output: "https://files/f.mp4", steps: [{ key: "listen", result: "48 words heard" }] }), NOW))
      .toEqual({ status: "done", url: "https://files/f.mp4", steps: [{ key: "listen", result: "48 words heard" }], error: null, noVoice: false, captionsOff: false, faults: [], notes: [], kept: false });
  });
  it("done with no file is a clip with no voice", () => {
    expect(toClipFinish(row({ status: "done", output: null }), NOW)).toMatchObject({ status: "done", url: null, noVoice: true });
  });
  it("a finish being made is working", () => expect(toClipFinish(row(), NOW)).toMatchObject({ status: "working", noVoice: false }));
  it("a finish nobody has touched for 35 minutes has failed", () => {
    expect(toClipFinish(row({ updated_at: "2026-12-30T09:24:00Z" }), NOW)).toMatchObject({ status: "failed", error: FINISH_FAILED });
  });
  it("a failed finish keeps its plain line", () => {
    expect(toClipFinish(row({ status: "failed", error: FINISH_FAILED }), NOW)).toMatchObject({ status: "failed", error: FINISH_FAILED });
  });
  it("a failed finish with no line still says something", () => {
    expect(toClipFinish(row({ status: "failed", error: null }), NOW)?.error).toBe(FINISH_FAILED);
  });
  it("lines of the wrong shape become none", () => {
    expect(toClipFinish(row({ steps: "oops" as never }), NOW)?.steps).toEqual([]);
    expect(toClipFinish(row({ steps: [{ key: "dance", result: 3 }, { key: "render", result: null }] as never }), NOW)?.steps).toEqual([{ key: "render", result: null }]);
  });
});

describe("what the check left on a finish (D732)", () => {
  const UM = { key: "not-in-script", text: 'A caption says "um", which is not in the script.' };
  const BRIEF = { key: "too-brief", text: "One caption is on screen too briefly to read." };
  it("a stopped finish carries its faults, has no file and no error", () => {
    expect(toClipFinish(row({ status: "stopped", faults: [UM], notes: [BRIEF] }), NOW)).toMatchObject({ status: "stopped", url: null, error: null, faults: [UM], notes: [BRIEF], kept: false });
  });
  it("a kept finish has its file and still carries the faults", () => {
    expect(toClipFinish(row({ status: "done", output: "https://x/f.mp4", faults: [UM], kept: true }), NOW)).toMatchObject({ status: "done", url: "https://x/f.mp4", faults: [UM], kept: true, noVoice: false, captionsOff: false });
  });
  it("says why nothing was laid over the clip", () => {
    expect(toClipFinish(row({ status: "done", as_made: "captions-off" }), NOW)).toMatchObject({ captionsOff: true, noVoice: false });
    expect(toClipFinish(row({ status: "done", as_made: "no-voice" }), NOW)).toMatchObject({ captionsOff: false, noVoice: true });
    // A finish from before the column: done with no file could only mean no voice.
    expect(toClipFinish(row({ status: "done", as_made: null }), NOW)).toMatchObject({ noVoice: true });
  });
  it("reads faults and notes loosely: a wrong shape becomes none", () => {
    expect(toClipFinish(row({ status: "stopped", faults: "x", notes: [{ key: "other", text: "y" }, { key: "too-brief" }] }), NOW)).toMatchObject({ faults: [], notes: [] });
  });
});
