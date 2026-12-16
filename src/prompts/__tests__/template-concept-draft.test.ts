import { describe, it, expect } from "vitest";
import { buildConceptDraftUser, rawConceptDraftSchema, conceptDraftPrompt, CONCEPT_DRAFT_SYSTEM } from "../template-concept-draft";
import { BEAT_LABELS } from "@/lib/templates/schema";
import { skinFields } from "@/lib/templates/__tests__/fixtures";

const validRaw = {
  name: "Night routine", idea: "Last step before bed.", lengthSeconds: 15, onScreen: "person", sound: "voice",
  beats: [{ label: "HOOK", shot: "At the mirror", startSeconds: 0, variables: ["who"] }],
  variables: [{ key: "who", example: "woman 18–30" }], notCovered: [],
};

describe("the concept draft prompt", () => {
  it("lists only the category's variables, by key, with their hints", () => {
    const user = buildConceptDraftUser({ name: "Skin", productTypes: ["Serum"], fields: skinFields }, null);
    expect(user).toContain("moment_of_use — Moment of use: When and where it is used, as a scene");
    expect(user).not.toContain("cant_claim");
    expect(user).toContain("Category: Skin");
    expect(user).not.toContain("Measured length");
  });
  it("tells the model the measured length and cuts, or that the picture never cuts", () => {
    const cat = { name: "Skin", productTypes: ["Serum"], fields: skinFields };
    const cut = buildConceptDraftUser(cat, { lengthSeconds: 15, cuts: [3.1, 6.6, 11.1] });
    expect(cut).toContain("Measured length: 15 s.");
    expect(cut).toContain("The picture cuts at these seconds: 3.1, 6.6, 11.1. So the reel has 4 shots.");
    expect(buildConceptDraftUser(cat, { lengthSeconds: 8, cuts: [] })).toContain("The picture never cuts: the reel is one continuous shot.");
  });
  it("only lets the model use the fixed beat labels", () => {
    expect(rawConceptDraftSchema.safeParse(validRaw).success).toBe(true);
    expect(rawConceptDraftSchema.safeParse({ ...validRaw, beats: [{ ...validRaw.beats[0], label: "TWIST" }] }).success).toBe(false);
  });
  it("names every label and the on-screen rule in the system text", () => {
    for (const label of BEAT_LABELS) expect(CONCEPT_DRAFT_SYSTEM).toContain(label);
    expect(CONCEPT_DRAFT_SYSTEM).toContain("even from behind");
    expect(conceptDraftPrompt.system).toBe(CONCEPT_DRAFT_SYSTEM);
  });
});
