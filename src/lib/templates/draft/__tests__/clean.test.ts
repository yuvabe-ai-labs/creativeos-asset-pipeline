import { describe, it, expect } from "vitest";
import { cleanConceptDraft } from "../clean";
import type { RawConceptDraft } from "@/prompts/template-concept-draft";

type RawBeat = RawConceptDraft["beats"][number];
const beat = (startSeconds: number, over: Partial<RawBeat> = {}): RawBeat => ({
  label: "BODY", startSeconds, job: " A job ", begins: "b", camera: "c", light: "l", framing: "f", movement: "m", product: "p", sample: "s", ...over,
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
    expect(d.beats).toEqual([{ label: "HOOK", at: 0.4, job: "A job", happens: "", begins: "b", camera: "c", light: "l", framing: "f", movement: "m", product: "p", sample: "s" }]);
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
  it("never fills product types or variables", () => {
    const d = cleanConceptDraft(raw, null);
    expect("productTypes" in d).toBe(false);
    expect("variables" in d).toBe(false);
  });
});
