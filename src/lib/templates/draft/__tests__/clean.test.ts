import { describe, it, expect } from "vitest";
import { cleanConceptDraft } from "../clean";
import type { RawConceptDraft } from "@/prompts/template-concept-draft";
import { skinFields } from "../../__tests__/fixtures";

const raw: RawConceptDraft = { name: " Night routine ", idea: "Last step before bed.", lengthSeconds: 21.6, onScreen: "person", sound: "voice",
  beats: [{ label: "HOOK", shot: " At the mirror ", startSeconds: 0.44, variables: ["who", "price", "skin_type"] }],
  variables: [{ key: "who", example: "woman 18–30" }, { key: "price", example: "₹499" }, { key: "what_it_is", example: "cream" }, { key: "who", example: "again" }],
  notCovered: ["a festive offer"] };

describe("cleanConceptDraft", () => {
  it("keeps only the category's variables, once each, and reports what it dropped", () => {
    const d = cleanConceptDraft(raw, { fields: skinFields }, null);
    expect(d.variables).toEqual([{ key: "who", example: "woman 18–30" }]);
    expect(d.notCovered).toEqual(["a festive offer", "price"]);
  });
  it("keeps a beat's variables only when the concept uses them, and tidies the rest", () => {
    const d = cleanConceptDraft(raw, { fields: skinFields }, null);
    expect(d.beats).toEqual([{ label: "HOOK", shot: "At the mirror", at: 0.4, variables: ["who"] }]); // not measured: the model's own time, to one decimal
    expect(d.name).toBe("Night routine");
    expect(d.lengthSeconds).toBe(22);
    expect(d.measured).toBeNull();
  });
  it("puts every beat on a measured cut, one beat per start, and takes the measured length", () => {
    const beat = (label: "HOOK" | "STEP" | "BODY" | "PAYOFF", startSeconds: number) => ({ label, shot: "s", startSeconds, variables: [] });
    const drifted = { ...raw, lengthSeconds: 14, beats: [beat("HOOK", 0.2), beat("STEP", 3.4), beat("BODY", 3.0), beat("PAYOFF", 10.8)] };
    const d = cleanConceptDraft(drifted, { fields: skinFields }, { lengthSeconds: 15.2, cuts: [3.1, 6.6, 11.1] });
    expect(d.beats.map((b) => [b.label, b.at])).toEqual([["HOOK", 0], ["STEP", 3.1], ["PAYOFF", 11.1]]);
    expect(d.lengthSeconds).toBe(15);
    expect(d.measured).toEqual({ lengthSeconds: 15, shots: 4 });
  });
  it("keeps one beat when the picture never cuts", () => {
    const three = { ...raw, beats: [0, 2, 5].map((t) => ({ label: "BODY" as const, shot: "s", startSeconds: t, variables: [] })) };
    expect(cleanConceptDraft(three, { fields: skinFields }, { lengthSeconds: 8, cuts: [] }).beats).toHaveLength(1);
  });
  it("holds the length to 5–60 s and the beats to 12", () => {
    const many = { ...raw, lengthSeconds: 140, beats: Array.from({ length: 15 }, () => raw.beats[0]) };
    const d = cleanConceptDraft(many, { fields: skinFields }, null);
    expect(d.lengthSeconds).toBe(60);
    expect(d.beats).toHaveLength(12);
  });
});
