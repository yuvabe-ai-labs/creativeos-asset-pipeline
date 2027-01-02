import { describe, it, expect } from "vitest";
import { draftLines, applyDraft, emptyConceptForm, measuredLine, leftOutShotsLine, clipProblem, shotTime, placesWarning, conceptSaveProblem } from "../view";
import type { ConceptDraft } from "../clean";
import { emptyBeat } from "../../fields";
import { CONCEPT_ID, SKIN_ID, nightRoutine } from "../../__tests__/fixtures";

const CLIP = "https://storage.example/templates/clips/x.mp4";
const SOURCE = { url: "https://www.pinterest.com/pin/1/", by: "someone", title: "A reel", description: "" };
const shot = { ...nightRoutine.beats[0], at: 0 };
const draft: ConceptDraft = {
  name: "Night routine", idea: "Last step before bed.", cameraStory: "Close.", feel: "Quiet.", lengthSeconds: 15, onScreen: "hands", sound: "music",
  beats: [shot], leftOut: ["Glow jar"], places: ["bathroom"], measured: { lengthSeconds: 15, shots: 4 }, leftOutShots: 0,
};

describe("the concept page's view of a draft", () => {
  it("says what is happening from the first moment", () => {
    expect(draftLines(undefined, 40)).toEqual([{ text: "Uploading the video… 40%", state: "running" }]);
    expect(draftLines(undefined, null)).toEqual([{ text: "Starting…", state: "running" }]);
    expect(draftLines({ status: "running", phase: "Watching the video…", error: null, draft: null, clipUrl: CLIP, source: null }, null)).toEqual([
      { text: "Opened the video", state: "done" }, { text: "Measured the cuts", state: "done" }, { text: "Watching the video…", state: "running" }]);
    expect(draftLines({ status: "queued", phase: "Queued…", error: null, draft: null, clipUrl: CLIP, source: null }, null)).toEqual([{ text: "Queued…", state: "running" }]);
    expect(draftLines({ status: "succeeded", phase: "Draft ready", error: null, draft, clipUrl: CLIP, source: null }, null)).toEqual([{ text: "Draft ready. Check it and save.", state: "done" }]);
    expect(draftLines({ status: "failed", phase: null, error: "Couldn't read the video. Fill the concept in by hand, or try again.", draft: null, clipUrl: CLIP, source: null }, null))
      .toEqual([{ text: "Couldn't read the video. Fill the concept in by hand, or try again.", state: "failed" }]);
  });
  it("says how many shots were left out, or nothing", () => {
    expect(leftOutShotsLine(0)).toBeNull();
    expect(leftOutShotsLine(1)).toBe("This video has more shots than a concept holds (12). 1 repeated shot from the middle was left out; the last shot is kept.");
    expect(leftOutShotsLine(2)).toBe("This video has more shots than a concept holds (12). 2 repeated shots from the middle were left out; the last shot is kept.");
  });
  it("opens a draft made before What happens existed", () => {
    const { happens: _gone, ...oldBeat } = shot;
    const { leftOutShots: _none, ...oldDraft } = draft;
    const form = applyDraft(emptyConceptForm("c1"), { ...oldDraft, beats: [oldBeat] } as unknown as ConceptDraft);
    expect(form.beats[0].happens).toBe("");
    expect(form.beats[0].job).toBe(shot.job);
  });
  it("never shows an empty line for a running job with no phase", () => {
    expect(draftLines({ status: "running", phase: null, error: null, draft: null, clipUrl: CLIP, source: null }, null)).toEqual([{ text: "Starting…", state: "running" }]);
  });
  it("starts a new concept empty, at 20 s with a person and a voice, switched on", () => {
    expect(emptyConceptForm("c1")).toEqual({
      id: null, categoryId: "c1", name: "", idea: "", cameraStory: "", feel: "", clipUrl: null, source: null, productTypes: [],
      onScreen: "person", sound: "voice", lengthSeconds: 20, beats: [], leftOut: [], active: true,
    });
  });
  it("applyDraft fills About, the shot sheet and what was left out; leaves the video, its source, product types and the switch", () => {
    const form = { ...emptyConceptForm("c1"), id: "k1", clipUrl: CLIP, source: SOURCE, productTypes: ["Serum"], active: false };
    const next = applyDraft(form, draft);
    expect(next).toMatchObject({
      id: "k1", categoryId: "c1", clipUrl: CLIP, source: SOURCE, productTypes: ["Serum"], active: false,
      name: draft.name, idea: draft.idea, cameraStory: "Close.", feel: "Quiet.", lengthSeconds: 15, onScreen: "hands", sound: "music",
      beats: draft.beats, leftOut: ["Glow jar"],
    });
    expect(next).not.toHaveProperty("places");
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

describe("a shot's time", () => {
  const beats = [0, 3, 17].map((at) => ({ ...emptyBeat(), at }));
  it("runs from its start to the next shot, or the end", () => {
    expect(shotTime(beats, 0, 20)).toBe("0:00–0:03");
    expect(shotTime(beats, 2, 20)).toBe("0:17–0:20");
  });
  it("never reads :60: the whole seconds are rounded first", () => {
    expect(shotTime([{ ...beats[0], at: 59.6 }], 0, 61)).toBe("1:00–1:01");
  });
  it("is empty when the shot has no time", () => {
    expect(shotTime([{ ...beats[0], at: null }], 0, 20)).toBe("");
  });
});

describe("places and the save problem", () => {
  it("warns only when the video uses more than one place", () => {
    expect(placesWarning([])).toBeNull();
    expect(placesWarning(["bathroom"])).toBeNull();
    expect(placesWarning(["bathroom", "bedroom"])).toBe("This video uses 2 places: bathroom, bedroom. A reel uses one, so check the shots still make sense in one place.");
  });
  const form = { ...emptyConceptForm(SKIN_ID), id: CONCEPT_ID, name: "Night routine", idea: "Last step.", clipUrl: CLIP, beats: nightRoutine.beats };
  it("gives the first message of the schema, or null", () => {
    expect(conceptSaveProblem({ ...form, beats: [{ ...form.beats[0], camera: "" }] })).toBe("Shot 1 needs how it begins, its camera and its light.");
    expect(conceptSaveProblem(form)).toBeNull();
  });
});
