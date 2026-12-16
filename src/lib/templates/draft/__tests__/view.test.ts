import { describe, it, expect } from "vitest";
import { draftLines, applyDraft, emptyConceptForm, measuredLine, clipProblem } from "../view";
import type { ConceptDraft } from "../clean";

const CLIP = "https://storage.example/templates/clips/x.mp4";
const draft: ConceptDraft = {
  name: "Night routine", idea: "Last step before bed.", lengthSeconds: 15, onScreen: "hands", sound: "music",
  beats: [{ label: "HOOK", shot: "At the mirror", at: 0, variables: ["who"] }], variables: [{ key: "who", example: "woman 18–30" }],
  notCovered: [], measured: { lengthSeconds: 15, shots: 4 },
};

describe("the concept page's view of a draft", () => {
  it("says what is happening from the first moment", () => {
    expect(draftLines(undefined, 40)).toEqual([{ text: "Uploading the video… 40%", state: "running" }]);
    expect(draftLines(undefined, null)).toEqual([{ text: "Starting…", state: "running" }]);
    expect(draftLines({ status: "running", phase: "Watching the video…", error: null, draft: null, clipUrl: CLIP }, null)).toEqual([
      { text: "Opened the video", state: "done" }, { text: "Measured the cuts", state: "done" }, { text: "Watching the video…", state: "running" }]);
    expect(draftLines({ status: "queued", phase: "Queued…", error: null, draft: null, clipUrl: CLIP }, null)).toEqual([{ text: "Queued…", state: "running" }]); // a line that is no step stands alone
    expect(draftLines({ status: "succeeded", phase: "Draft ready", error: null, draft, clipUrl: CLIP }, null)).toEqual([{ text: "Draft ready. Check it and save.", state: "done" }]);
    expect(draftLines({ status: "failed", phase: null, error: "Couldn't read the video. Fill the concept in by hand, or try again.", draft: null, clipUrl: CLIP }, null))
      .toEqual([{ text: "Couldn't read the video. Fill the concept in by hand, or try again.", state: "failed" }]);
  });
  it("never shows an empty line for a running job with no phase", () => {
    expect(draftLines({ status: "running", phase: null, error: null, draft: null, clipUrl: CLIP }, null)).toEqual([{ text: "Starting…", state: "running" }]);
  });
  it("starts a new concept empty, at 20 s with a person and a voice, switched on", () => {
    expect(emptyConceptForm("c1")).toEqual({ id: null, categoryId: "c1", name: "", idea: "", clipUrl: null, productTypes: [], onScreen: "person", sound: "voice", lengthSeconds: 20, beats: [], variables: [], active: true });
  });
  it("fills the form from a draft and keeps what a draft doesn't know", () => {
    const form = { ...emptyConceptForm("c1"), id: "k1", clipUrl: CLIP, productTypes: ["Serum"], active: false };
    const next = applyDraft(form, draft);
    expect(next).toMatchObject({ id: "k1", categoryId: "c1", clipUrl: CLIP, productTypes: ["Serum"], active: false, name: draft.name, idea: draft.idea, lengthSeconds: 15, onScreen: "hands", beats: draft.beats, variables: draft.variables, sound: draft.sound });
    expect(next).not.toHaveProperty("notCovered");
    expect(next).not.toHaveProperty("measured");
  });
  it("says what was measured, or that the times are a guess", () => {
    expect(measuredLine({ lengthSeconds: 15, shots: 4 })).toBe("Measured: 15 s, 4 shots.");
    expect(measuredLine({ lengthSeconds: 8, shots: 1 })).toBe("Measured: 8 s, 1 shot.");
    expect(measuredLine(null)).toBe("Couldn't measure this video, so the times are the app's best guess. Check them against the video.");
  });
  it("turns away a file that isn't a small enough video before it is sent", () => {
    expect(clipProblem({ name: "reel.MP4", size: 5_000_000 })).toBeNull();
    expect(clipProblem({ name: "reel.gif", size: 10 })).toBe("Upload a video: mp4, mov or webm.");
    expect(clipProblem({ name: "reel.mov", size: 30 * 1024 * 1024 })).toBe("That video is over 20 MB. Upload a shorter or smaller one.");
  });
});
