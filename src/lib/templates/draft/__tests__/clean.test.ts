import { describe, it, expect } from "vitest";
import { cleanConceptDraft } from "../clean";
import type { RawConceptDraft } from "@/prompts/template-concept-draft";

type RawBeat = RawConceptDraft["beats"][number];
const beat = (startSeconds: number, over: Partial<RawBeat> = {}): RawBeat => ({
  label: "BODY", startSeconds, job: " A job ", happens: " She lifts it. ", begins: "b", camera: "c", light: "l", framing: "f", movement: "m", product: "p", sample: "s", ...over,
});
const raw: RawConceptDraft = {
  name: " Night routine ", idea: "Last step before bed.", cameraStory: " Close and handheld. ", feel: " Quiet. ", lengthSeconds: 21.6,
  onScreen: "person", sound: "voice", beats: [beat(0.44, { label: "HOOK" })], leftOut: [], places: [],
};

describe("cleanConceptDraft", () => {
  it("tidies the About text and keeps the model's own time, to one decimal, when not measured", () => {
    const d = cleanConceptDraft(raw, null);
    expect(d.name).toBe("Night routine");
    expect(d.cameraStory).toBe("Close and handheld.");
    expect(d.feel).toBe("Quiet.");
    expect(d.lengthSeconds).toBe(22);
    expect(d.measured).toBeNull();
    expect(d.beats).toEqual([{ label: "HOOK", at: 0.4, job: "A job", happens: "She lifts it.", begins: "b", camera: "c", light: "l", framing: "f", movement: "m", product: "p", sample: "s" }]);
  });
  it("puts every beat on a measured cut, one per shot, with all its cells trimmed and capped", () => {
    const d = cleanConceptDraft({ ...raw, lengthSeconds: 14, beats: [beat(0.2), beat(3.1, { camera: "x".repeat(400) }), beat(3.3)] }, { lengthSeconds: 15.2, cuts: [3] });
    expect(d.beats.map((b) => b.at)).toEqual([0, 3]);
    expect(d.beats[1].camera).toHaveLength(300);
    expect(d.lengthSeconds).toBe(15);
    expect(d.measured).toEqual({ lengthSeconds: 15, shots: 2 });
  });
  it("keeps one beat when the picture never cuts", () => {
    const three = { ...raw, beats: [0, 2, 5].map((t) => beat(t)) };
    expect(cleanConceptDraft(three, { lengthSeconds: 8, cuts: [] }).beats).toHaveLength(1);
  });
  it("keeps what was left out and the places, without repeats or blanks", () => {
    const d = cleanConceptDraft({ ...raw, leftOut: ["Glow jar", "glow jar ", ""], places: ["bathroom", "Bathroom", "bedroom"] }, null);
    expect(d.leftOut).toEqual(["Glow jar"]);
    expect(d.places).toEqual(["bathroom", "bedroom"]);
  });
  it("holds the length to 5–60 s and the beats to 12", () => {
    const d = cleanConceptDraft({ ...raw, lengthSeconds: 140, beats: Array.from({ length: 15 }, () => raw.beats[0]) }, null);
    expect(d.lengthSeconds).toBe(60);
    expect(d.beats).toHaveLength(12);
  });
  it("trims and caps What happens at 600 characters", () => {
    const d = cleanConceptDraft({ ...raw, beats: [beat(0, { happens: `  ${"x".repeat(700)}  ` })] }, null);
    expect(d.beats[0].happens).toHaveLength(600);
  });
  // HOOK, eleven STEP, OUTRO, a second apart, except that the beat after the one at 5 starts at 5.4: the STEP at 5 runs shortest.
  const thirteenStarts = [0, 1, 2, 3, 4, 5, 5.4, 7, 8, 9, 10, 11, 12];
  const thirteen = { ...raw, beats: thirteenStarts.map((t, i) => beat(t, { label: i === 0 ? "HOOK" : i === 12 ? "OUTRO" : "STEP", sample: `shot ${i + 1}` })) };
  it("keeps the last shot of a video with more than 12, leaving out a repeated one from the middle", () => {
    const d = cleanConceptDraft(thirteen, null);
    expect(d.beats).toHaveLength(12);
    expect(d.beats[0].label).toBe("HOOK");
    expect(d.beats.at(-1)).toMatchObject({ label: "OUTRO", sample: "shot 13", at: 12 });
    expect(d.beats.some((b) => b.at === 5)).toBe(false);
    expect(d.leftOutShots).toBe(1);
  });
  it("does the same when the app measured the cuts", () => {
    const d = cleanConceptDraft(thirteen, { lengthSeconds: 13, cuts: thirteenStarts.slice(1) });
    expect(d.beats).toHaveLength(12);
    expect(d.beats.at(-1)).toMatchObject({ label: "OUTRO", at: 12 });
    expect(d.measured).toEqual({ lengthSeconds: 13, shots: 13 });
    expect(d.leftOutShots).toBe(1);
  });
  it("still keeps the first and the last when no label repeats", () => {
    const beats = Array.from({ length: 14 }, (_, i) => beat(i, { label: i === 0 ? "HOOK" : i === 13 ? "OUTRO" : i % 2 ? "STEP" : "BODY" }));
    const d = cleanConceptDraft({ ...raw, beats }, null);
    expect(d.beats).toHaveLength(12);
    expect(d.beats[0]).toMatchObject({ label: "HOOK", at: 0 });
    expect(d.beats.at(-1)).toMatchObject({ label: "OUTRO", at: 13 });
    expect(d.leftOutShots).toBe(2);
  });
  it("leaves nothing out of a video with 12 shots or fewer", () => {
    const twelve = { ...raw, beats: Array.from({ length: 12 }, (_, i) => beat(i)) };
    expect(cleanConceptDraft(twelve, { lengthSeconds: 12, cuts: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] }).leftOutShots).toBe(0);
    expect(cleanConceptDraft(twelve, null).beats).toHaveLength(12);
    expect(cleanConceptDraft(raw, null).leftOutShots).toBe(0);
  });
  it("never fills product types or variables", () => {
    const d = cleanConceptDraft(raw, null);
    expect("productTypes" in d).toBe(false);
    expect("variables" in d).toBe(false);
  });
});
