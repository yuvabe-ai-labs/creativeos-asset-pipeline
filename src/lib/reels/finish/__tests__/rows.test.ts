import { describe, expect, it } from "vitest";
import type { ReelFinishRow } from "@/lib/db/types";
import { END_CARDS, END_CARD_LABEL, END_LOGO_UNUSABLE, END_NO_WORDS, END_STEP_NO_WORDS, END_STEP_READY, END_STEP_WAITING, END_WORDS_FAILED, END_WORDS_NOT_KEPT, endWaiting, DEFAULT_END_CARD, DEFAULT_TRANSITIONS, FINISH_FAILED, FINISH_SETTINGS_FAILED, FINISH_STEP_KEYS, FINISH_STEP_LABEL, PLACE_NOT_LOOKED, TRANSITIONS, TRANSITION_LABEL, noteNoPlace, placeResult, transitionsNote, transitionsResult } from "../../constants";
import { readEndMade, readEndWords, readFinishNotes, readFinishSettings, readClipTransitions, readFinishSteps, readLook, toClipFinish } from "../rows";

const NOW = Date.parse("2026-12-30T10:00:00Z");
const row = (over: Partial<ReelFinishRow> = {}): ReelFinishRow => ({
  id: "f1", org_id: "o1", reel_id: "r1", version_id: "v1", status: "working", steps: [], words: null, output: null, error: null,
  faults: [], notes: [], trimmed: false, made_with: null, stressed: null, look: null, transitions: null,
  run_token: "t1", created_at: "2026-12-30T09:59:00Z", updated_at: "2026-12-30T09:59:00Z", ...over,
});

describe("a clip's finish, as the board reads it", () => {
  it("a clip with no row has no finish", () => expect(toClipFinish(undefined, NOW)).toBeNull());
  it("a finished clip gives its file", () => {
    expect(toClipFinish(row({ status: "done", output: "https://files/f.mp4", steps: [{ key: "listen", result: "48 words heard" }] }), NOW))
      .toEqual({ status: "done", url: "https://files/f.mp4", steps: [{ key: "listen", result: "48 words heard" }], error: null, noVoice: false, faults: [], notes: [], madeWith: null, end: null, owesTransitions: false });
  });
  it("done with no file is a clip with no voice", () => {
    expect(toClipFinish(row({ status: "done", output: null }), NOW)).toMatchObject({ status: "done", url: null, noVoice: true });
  });
  it("a finish being made is working", () => expect(toClipFinish(row(), NOW)).toMatchObject({ status: "working", noVoice: false }));
  // D740: the list read carries only the first cut and the first cut's ranking, never the whole value.
  it("a finished reel whose cuts are measured and not ranked owes its transitions", () => {
    const done = { status: "done" as const, output: "https://files/f.mp4" };
    expect(toClipFinish({ ...row(done), first_cut: 2.417, first_ranked: null }, NOW)?.owesTransitions).toBe(true);
    expect(toClipFinish({ ...row(done), first_cut: 2.417, first_ranked: [] }, NOW)?.owesTransitions).toBe(false);
    expect(toClipFinish({ ...row(done), first_cut: 2.417, first_ranked: ["flash"] }, NOW)?.owesTransitions).toBe(false);
    expect(toClipFinish({ ...row(done), first_cut: null, first_ranked: null }, NOW)?.owesTransitions).toBe(false);
    expect(toClipFinish(row(done), NOW)?.owesTransitions).toBe(false);
    expect(toClipFinish({ ...row(), first_cut: 2.417, first_ranked: null }, NOW)?.owesTransitions).toBe(false);
  });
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
    expect(FINISH_STEP_KEYS).toEqual(["listen", "check", "stress", "place", "transitions", "end", "render"]);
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
    const four = ["flash", "leak", "zoom", "dip"];
    const end = { endCard: "over", useName: false };
    expect(readFinishSettings({})).toEqual({ captionStyle: "highlight", transitions: four, ...end });
    expect(readFinishSettings(null)).toEqual({ captionStyle: "highlight", transitions: four, ...end });
    expect(readFinishSettings({ captionStyle: "wavy" })).toEqual({ captionStyle: "highlight", transitions: four, ...end });
  });
  it("a known style is kept, and a reel with no transitions setting has the four defaults", () =>
    expect(readFinishSettings({ captionStyle: "slam" })).toEqual({ captionStyle: "slam", transitions: ["flash", "leak", "zoom", "dip"], endCard: "over", useName: false }));
  it("transitions keep their valid kinds, each once, in tile order", () => {
    expect(readFinishSettings({ captionStyle: "slam", transitions: ["dip", "dip", "wipe"] }).transitions).toEqual(["dip"]);
    expect(readFinishSettings({ transitions: ["dip", "flash", "whip"] }).transitions).toEqual(["flash", "whip", "dip"]);
  });
  it("an empty list stays empty: every tile off is a choice", () => expect(readFinishSettings({ transitions: [] }).transitions).toEqual([]));
  it("anything that is not a list gives the defaults", () => {
    for (const transitions of ["dip", 3, null, {}]) expect(readFinishSettings({ transitions }).transitions).toEqual(DEFAULT_TRANSITIONS);
  });
  it("keeps a transitions note and a no-voice note, and a transitions step", () => {
    const notes = [{ key: "transitions", text: "In this reel: plain cuts only." }, { key: "no-voice", text: "x" }];
    expect(readFinishNotes(notes)).toEqual(notes);
    expect(readFinishSteps([{ key: "transitions", result: "On 1 of 2 cuts" }])).toEqual([{ key: "transitions", result: "On 1 of 2 cuts" }]);
    expect(FINISH_STEP_KEYS).toEqual(["listen", "check", "stress", "place", "transitions", "end", "render"]);
    expect(FINISH_STEP_LABEL.transitions).toEqual({ now: "Choosing transitions…", done: "Transitions chosen" });
  });
  it("the five transitions, their labels, and the settings message", () => {
    expect(TRANSITIONS).toEqual(["flash", "leak", "zoom", "whip", "dip"]);
    expect(TRANSITIONS.map((k) => TRANSITION_LABEL[k])).toEqual(["Flash", "Light leak", "Zoom", "Whip", "Dip to dark"]);
    expect(FINISH_SETTINGS_FAILED).toBe("Could not save the setting. Try again.");
  });
  describe("what is said about transitions", () => {
    it("the step's line counts the cuts", () => {
      expect(transitionsResult(2, 4, "ok")).toBe("On 2 of 4 cuts");
      expect(transitionsResult(1, 1, "ok")).toBe("On 1 of 1 cut");
    });
    it("the step's line says why there are none", () => {
      expect(transitionsResult(0, 3, "ok")).toBe("Plain cuts only");
      expect(transitionsResult(0, 0, "no-cuts")).toBe("The clip has no cuts");
      expect(transitionsResult(0, 3, "not-ranked")).toBe("Could not choose transitions, so every cut is plain");
    });
    it("the note names each transition on its cut", () => {
      expect(transitionsNote(["dip", null, "leak"], "ok")).toBe("In this reel: a dip to dark on the first cut, a light leak on the third cut.");
      expect(transitionsNote(["flash", "zoom", "whip"], "ok")).toBe("In this reel: a flash on the first cut, a zoom on the second cut, a whip on the third cut.");
    });
    it("the note counts past the tenth cut in numbers", () => {
      const perCut = Array.from({ length: 12 }, (_, i) => (i === 9 ? "flash" : i === 11 ? "zoom" : null));
      expect(transitionsNote(perCut, "ok")).toBe("In this reel: a flash on the tenth cut, a zoom on cut 12.");
    });
    it("the note when none is used, and when none is allowed", () => {
      expect(transitionsNote([null, null], "ok")).toBe("In this reel: plain cuts only.");
      expect(transitionsNote([null], "none-allowed")).toBeNull();
    });
  });
});

describe("what a finish was made with (D734)", () => {
  it("a finish made before caption styles has none", () => {
    expect(toClipFinish(row({ status: "done", output: "https://x/f.mp4" }), NOW)?.madeWith).toBeNull();
  });
  it("a finish says the style it was made in", () => {
    expect(toClipFinish(row({ status: "done", output: "https://x/f.mp4", made_with: { captionStyle: "slam" } }), NOW)?.madeWith).toEqual({ captionStyle: "slam", transitions: DEFAULT_TRANSITIONS, endCard: "over", useName: false });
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

describe("reading a clip's transitions", () => {
  it("null, and anything that is not an object with cuts, is not measured", () => {
    for (const value of [null, undefined, "x", 3, [], {}]) expect(readClipTransitions(value)).toBeNull();
  });
  it("a kept value is cleaned", () =>
    expect(readClipTransitions({ cuts: [4.2, -1, 9.8], shots: 3, ranked: [["dip", "wipe"], ["flash"]], order: [1, 1, 5] })).toEqual({
      cuts: [4.2, 9.8], shots: 3, ranked: [["dip"], ["flash"]], order: [1, 0],
    }));
});

describe("the end card, as kept on a reel and on its finish (0135)", () => {
  const WORDS = { line: "Glow", button: "Shop now", where: "On Nykaa" };
  it("a reel with no end card setting starts on the last shot, with the logo", () => {
    expect(readFinishSettings({})).toMatchObject({ endCard: "over", useName: false });
    expect(readFinishSettings({ endCard: "banana", useName: "yes" })).toMatchObject({ endCard: "over", useName: false });
  });
  it("keeps a chosen look and a skipped logo", () =>
    expect(readFinishSettings({ endCard: "none", useName: true })).toMatchObject({ endCard: "none", useName: true }));
  it("reads the words loosely: each a trimmed string, empty when missing", () => {
    expect(readEndWords({ line: " Glow ", button: 3 })).toEqual({ line: "Glow", button: "", where: "" });
    for (const value of [null, undefined, "x", 3, []]) expect(readEndWords(value)).toBeNull();
  });
  it("a made end card keeps that its logo could not be used, only when it is exactly true", () => {
    const end = { state: "made", words: { line: "Glow", button: "", where: "" }, mark: "name" };
    expect(readEndMade({ end: { ...end, unusable: true } })).toEqual({ ...end, unusable: true });
    for (const unusable of [false, "true", 1, null]) expect(readEndMade({ end: { ...end, unusable } })).toStrictEqual(end);
  });
  it("reads what a finish's end card was made with", () => {
    expect(readEndMade({ captionStyle: "slam" })).toBeNull();
    expect(readEndMade(null)).toBeNull();
    for (const state of ["waiting", "no-words", "off", "failed"]) expect(readEndMade({ end: { state } })).toEqual({ state });
    expect(readEndMade({ end: { state: "made", words: WORDS, mark: "name" } })).toEqual({ state: "made", words: WORDS, mark: "name" });
    for (const end of [{ state: "gone" }, { state: "made", mark: "logo" }, { state: "made", words: WORDS, mark: "x" }, "made"]) expect(readEndMade({ end })).toBeNull();
  });
  it("a finish carries its end card only once it is done", () => {
    const made_with = { captionStyle: "slam", end: { state: "waiting" } };
    expect(toClipFinish(row({ status: "done", output: "https://x/f.mp4", made_with }), NOW)?.end).toEqual({ state: "waiting" });
    expect(toClipFinish(row({ status: "working", made_with }), NOW)?.end).toBeNull();
    expect(toClipFinish(row({ status: "failed", made_with }), NOW)?.end).toBeNull();
  });
  it("keeps an end step and an end card note", () => {
    const notes = [{ key: "end-card", text: END_NO_WORDS }];
    expect(readFinishNotes(notes)).toEqual(notes);
    expect(readFinishSteps([{ key: "end", result: END_STEP_READY }])).toEqual([{ key: "end", result: "End card ready" }]);
    expect(FINISH_STEP_LABEL.end).toEqual({ now: "Writing the end card…", done: "End card" });
  });
  it("says the board's words", () => {
    expect(END_CARDS).toEqual(["none", "over", "card", "full"]);
    expect(END_CARDS.map((k) => END_CARD_LABEL[k])).toEqual(["None", "On the last shot", "Card, after the clip", "Full page, after the clip"]);
    expect(DEFAULT_END_CARD).toBe("over");
    expect(END_WORDS_FAILED).toBe("Could not save the end card's words. Try again.");
    expect(endWaiting("DermDoc")).toBe("No end card yet: it is waiting for DermDoc's logo.");
    expect(END_NO_WORDS).toBe("The end card's words could not be written, so this reel has no end card. Type them below, then finish again.");
    expect(END_WORDS_NOT_KEPT).toBe("The end card's words could not be saved. Finish again to write them again.");
    expect(END_LOGO_UNUSABLE).toBe("The logo could not be used, so the end card shows the brand's name.");
    expect([END_STEP_READY, END_STEP_WAITING, END_STEP_NO_WORDS]).toEqual(["End card ready", "Waiting for the logo", "Could not write the end card's words"]);
  });
});
