import { describe, it, expect } from "vitest";
import { buildConceptDraftUser, rawConceptDraftSchema, conceptDraftPrompt, CONCEPT_DRAFT_SYSTEM } from "../template-concept-draft";
import { BEAT_LABELS } from "@/lib/templates/schema";
import { skin } from "@/lib/templates/__tests__/fixtures";

const validBeat = {
  label: "HOOK", startSeconds: 0, job: "Open on the person", happens: "She lifts a product to her chin, eyes on the lens.", begins: "On her face", camera: "Handheld, close", light: "Warm lamp",
  framing: "Face and jar", movement: "Slow push in", product: "A product at chin height", sample: "She lifts the Glow jar",
};
const validRaw = {
  name: "Night routine", idea: "Last step before bed.", cameraStory: "Close and handheld.", feel: "Quiet and warm.",
  lengthSeconds: 15, onScreen: "person", sound: "voice", beats: [validBeat], leftOut: ["Glow jar"], places: ["bathroom"],
};

describe("the concept draft prompt", () => {
  it("asks for every cell of the shot sheet and both About paragraphs", () => {
    for (const word of ["cameraStory", "feel", "job", "begins", "camera", "light", "framing", "movement", "product", "sample", "leftOut", "places"])
      expect(CONCEPT_DRAFT_SYSTEM).toContain(word);
  });
  it("keeps the sample's own product out of the kept and filmed-again cells", () => {
    expect(CONCEPT_DRAFT_SYSTEM).toContain("Never name this video's product, brand, price or the words on its pack");
  });
  it("asks what happens in each shot, without the sample's product", () => {
    expect(CONCEPT_DRAFT_SYSTEM).toContain("- happens: what happens in this shot, in two or three sentences");
    expect(CONCEPT_DRAFT_SYSTEM).toContain("where they look, the look on their face, and what the shot does for the reel's story");
    const { happens: _happens, ...noHappens } = validBeat;
    expect(rawConceptDraftSchema.safeParse({ ...validRaw, beats: [noHappens] }).success).toBe(false);
  });
  it("is version 2.1.0 and names every label and the on-screen rule", () => {
    expect(conceptDraftPrompt.version).toBe("2.1.0");
    for (const label of BEAT_LABELS) expect(CONCEPT_DRAFT_SYSTEM).toContain(label);
    expect(CONCEPT_DRAFT_SYSTEM).toContain("even from behind");
    expect(conceptDraftPrompt.system).toBe(CONCEPT_DRAFT_SYSTEM);
  });
  it("the user message has the category, the measured cuts and no list of variables", () => {
    const u = buildConceptDraftUser(skin, { lengthSeconds: 20, cuts: [3, 6] });
    expect(u).toContain("Category: Skin");
    expect(u).toContain("Measured length: 20 s.");
    expect(u).toContain("The picture cuts at these seconds: 3, 6. So the reel has 3 shots.");
    expect(u).not.toMatch(/variable/i);
    expect(buildConceptDraftUser(skin, null)).not.toContain("Measured length");
    expect(buildConceptDraftUser(skin, { lengthSeconds: 8, cuts: [] })).toContain("The picture never cuts: the reel is one continuous shot.");
  });
  it("only lets the model use the fixed beat labels, and needs every cell", () => {
    expect(rawConceptDraftSchema.safeParse(validRaw).success).toBe(true);
    expect(rawConceptDraftSchema.safeParse({ ...validRaw, beats: [{ ...validBeat, label: "TWIST" }] }).success).toBe(false);
    const { camera: _camera, ...noCamera } = validBeat;
    expect(rawConceptDraftSchema.safeParse({ ...validRaw, beats: [noCamera] }).success).toBe(false);
  });
});
