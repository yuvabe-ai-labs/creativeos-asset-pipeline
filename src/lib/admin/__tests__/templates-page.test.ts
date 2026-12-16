import { describe, it, expect } from "vitest";
import { categorySummary, conceptSummary, conceptChanges } from "../templates-page";
import { skinFields, oneFixed, nightRoutine, productHero } from "@/lib/templates/__tests__/fixtures";

describe("Admin › Templates words", () => {
  it("sums up a category in one line", () => {
    expect(categorySummary({ fields: skinFields, conceptCount: 6, clipCount: 4 })).toBe("11 fields · 6 fixed, 5 variable · 6 concepts · 4 with a video");
    expect(categorySummary({ fields: [oneFixed], conceptCount: 1, clipCount: 0 })).toBe("1 field · 1 fixed, 0 variable · 1 concept · none with a video");
    expect(categorySummary({ fields: [oneFixed], conceptCount: 0, clipCount: 0 })).toBe("1 field · 1 fixed, 0 variable · no concepts yet");
  });
  it("sums up a concept in one line", () => {
    expect(conceptSummary(nightRoutine)).toBe("20 s · person · voice · 6 beats");
    expect(conceptSummary(productHero)).toBe("20 s · hands only · music only · 7 beats");
    expect(conceptSummary({ ...nightRoutine, onScreen: "none", beats: [nightRoutine.beats[0]] })).toBe("20 s · nobody · voice · 1 beat");
  });
  it("names the variables a concept changes, in its own order", () => {
    expect(conceptChanges(nightRoutine, skinFields)).toBe("Changes: Moment of use, Who, Concern, Visible on camera");
  });
});
