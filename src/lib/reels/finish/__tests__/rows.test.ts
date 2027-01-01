import { describe, expect, it } from "vitest";
import type { ReelFinishRow } from "@/lib/db/types";
import { FINISH_FAILED, FINISH_STEP_KEYS, FINISH_STEP_LABEL, PLACE_NOT_LOOKED, noteNoPlace, placeResult } from "../../constants";
import { readFinishNotes, readFinishSettings, readFinishSteps, readLook, toClipFinish } from "../rows";

const NOW = Date.parse("2026-12-30T10:00:00Z");
const row = (over: Partial<ReelFinishRow> = {}): ReelFinishRow => ({
  id: "f1", org_id: "o1", reel_id: "r1", version_id: "v1", status: "working", steps: [], words: null, output: null, error: null,
  faults: [], notes: [], trimmed: false, made_with: null, stressed: null, look: null,
  run_token: "t1", created_at: "2026-12-30T09:59:00Z", updated_at: "2026-12-30T09:59:00Z", ...over,
});

describe("a clip's finish, as the board reads it", () => {
  it("a clip with no row has no finish", () => expect(toClipFinish(undefined, NOW)).toBeNull());
  it("a finished clip gives its file", () => {
    expect(toClipFinish(row({ status: "done", output: "https://files/f.mp4", steps: [{ key: "listen", result: "48 words heard" }] }), NOW))
      .toEqual({ status: "done", url: "https://files/f.mp4", steps: [{ key: "listen", result: "48 words heard" }], error: null, noVoice: false, faults: [], notes: [], madeWith: null });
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
  const UM = { key: "not-in-script", text: 'The captions say "um", which is not in the script.' };
  const BRIEF = { key: "too-brief", text: "One caption is on screen too briefly to read." };
  const OUT = { key: "taken-out", text: '"um" was taken out of the captions.' };
  it("a finished reel carries what was found and what is only noted", () => {
    expect(toClipFinish(row({ status: "done", output: "https://x/f.mp4", faults: [UM], notes: [BRIEF] }), NOW)).toMatchObject({ status: "done", url: "https://x/f.mp4", faults: [UM], notes: [BRIEF] });
    expect(toClipFinish(row({ status: "done", output: "https://x/f.mp4", notes: [OUT], trimmed: true }), NOW)).toMatchObject({ faults: [], notes: [OUT] });
  });
  it("says nothing of it while the reel is finished again, or after a failure", () => {
    expect(toClipFinish(row({ status: "working", faults: [UM], notes: [BRIEF] }), NOW)).toMatchObject({ faults: [], notes: [] });
    expect(toClipFinish(row({ status: "failed", faults: [UM] }), NOW)).toMatchObject({ faults: [] });
  });
  it("reads faults and notes loosely: a wrong shape becomes none", () => {
    expect(toClipFinish(row({ status: "done", faults: "x", notes: [{ key: "other", text: "y" }, { key: "too-brief" }] }), NOW)).toMatchObject({ faults: [], notes: [] });
  });
});

describe("keeping captions off faces and the product (D738)", () => {
  it("the step sits between choosing the words to stress and making the reel", () => {
    expect(FINISH_STEP_KEYS).toEqual(["listen", "check", "stress", "place", "render"]);
    expect(FINISH_STEP_LABEL.place).toEqual({ now: "Keeping captions off the product and faces…", done: "Captions placed" });
  });
  it("the step's result says how many shots were moved, and how many were left off", () => {
    expect(placeResult(0, 5, 0)).toBe("Nothing in the way");
    expect(placeResult(2, 5, 0)).toBe("Moved in 2 of 5 shots");
    expect(placeResult(1, 1, 0)).toBe("Moved in 1 of 1 shot");
    expect(placeResult(2, 5, 1)).toBe("Moved in 2 of 5 shots, left off in 1");
    expect(placeResult(0, 3, 1)).toBe("Left off in 1 of 3 shots");
  });
  it("a look that failed says captions stay where they are", () => {
    expect(PLACE_NOT_LOOKED).toBe("Could not look at the clip, so captions stay where they are");
  });
  it("the note under the reel counts the shots left without captions", () => {
    expect(noteNoPlace(1)).toBe("In 1 shot there was no clear place for captions, so they were left off.");
    expect(noteNoPlace(2)).toBe("In 2 shots there was no clear place for captions, so they were left off.");
  });
  it("a finish's lines keep the place step, and its notes the no-place note", () => {
    expect(readFinishSteps([{ key: "place", result: "Nothing in the way" }])).toEqual([{ key: "place", result: "Nothing in the way" }]);
    const NOTE = { key: "no-place", text: noteNoPlace(1) };
    expect(readFinishNotes([NOTE])).toEqual([NOTE]);
    expect(toClipFinish(row({ status: "done", output: "https://x/f.mp4", notes: [NOTE] }), NOW)?.notes).toEqual([NOTE]);
  });
});

describe("what was found in a clip, as kept on its finish (0133)", () => {
  it("a clip that has not been looked at has none", () => {
    for (const value of [null, undefined, "x", 3, []]) expect(readLook(value)).toBeNull();
  });
  it("a kept look is read through the cleaning, so nothing unusable reaches the page", () => {
    const face = { kind: "face", x: 300, y: 400, w: 200, h: 260 };
    expect(readLook({ cuts: [6, 2.5, "x"], frames: [{ t: 0, found: [face, { kind: "hand", x: 1, y: 1, w: 5, h: 5 }] }] })).toEqual({ cuts: [2.5, 6], frames: [{ t: 0, found: [face] }] });
    // Looked at, nothing found: an empty look, not "not looked at".
    expect(readLook({})).toEqual({ cuts: [], frames: [] });
  });
});

describe("a reel's finish settings, as kept on the reel (0132)", () => {
  it("anything unknown becomes the default, Highlight", () => {
    expect(readFinishSettings({})).toEqual({ captionStyle: "highlight" });
    expect(readFinishSettings(null)).toEqual({ captionStyle: "highlight" });
    expect(readFinishSettings({ captionStyle: "wavy" })).toEqual({ captionStyle: "highlight" });
  });
  it("a known style is kept", () => expect(readFinishSettings({ captionStyle: "slam" })).toEqual({ captionStyle: "slam" }));
});

describe("what a finish was made with (D734)", () => {
  it("a finish made before caption styles has none", () => {
    expect(toClipFinish(row({ status: "done", output: "https://x/f.mp4" }), NOW)?.madeWith).toBeNull();
  });
  it("a finish says the style it was made in", () => {
    expect(toClipFinish(row({ status: "done", output: "https://x/f.mp4", made_with: { captionStyle: "slam" } }), NOW)?.madeWith).toEqual({ captionStyle: "slam" });
  });
  it("done with no file in the style None is not a clip with no voice", () => {
    expect(toClipFinish(row({ status: "done", output: null, made_with: { captionStyle: "none" } }), NOW)).toMatchObject({ url: null, noVoice: false, madeWith: { captionStyle: "none" } });
  });
  it("reads a too-wide note", () => {
    const WIDE = { key: "too-wide", text: "x" };
    expect(toClipFinish(row({ status: "done", output: "https://x/f.mp4", notes: [WIDE] }), NOW)?.notes).toEqual([WIDE]);
  });

  describe("a finished reel being made again (D734)", () => {
    const STUCK = "2026-12-30T09:24:00Z";
    it("stopped without a word while it still has its earlier file: it reads as finished with that file, never as failed", () => {
      expect(toClipFinish(row({ updated_at: STUCK, output: "https://files/f.mp4", made_with: { captionStyle: "highlight" } }), NOW))
        .toMatchObject({ status: "done", url: "https://files/f.mp4", error: null, madeWith: { captionStyle: "highlight" } });
    });
    it("stopped without a word after captions were off: it reads as finished with captions off", () => {
      expect(toClipFinish(row({ updated_at: STUCK, made_with: { captionStyle: "none" } }), NOW)).toMatchObject({ status: "done", url: null, noVoice: false });
    });
    it("a first finish that stopped without a word has still failed", () => {
      expect(toClipFinish(row({ updated_at: STUCK }), NOW)).toMatchObject({ status: "failed" });
    });
    it("a finished reel keeps the line that says it could not be finished again", () => {
      expect(toClipFinish(row({ status: "done", output: "https://files/f.mp4", error: "again failed" }), NOW)).toMatchObject({ status: "done", error: "again failed" });
    });
  });
});
