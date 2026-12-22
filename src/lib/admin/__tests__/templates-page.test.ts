import { describe, it, expect } from "vitest";
import { categorySummary, conceptSummary, detailsSummary, rulesSummary, RULES_NOTE } from "../templates-page";
import { skinFields, skinRules, nightRoutine } from "@/lib/templates/__tests__/fixtures";

describe("Admin › Templates words", () => {
  it("sums up the details and the rules", () => {
    expect(detailsSummary(skinFields)).toBe("9 details · 3 change between ideas");
    expect(detailsSummary([skinFields[0]])).toBe("1 detail · none change between ideas");
    expect(rulesSummary(skinRules)).toBe("5 rules");
    expect(rulesSummary([skinRules[0]])).toBe("1 rule");
    expect(rulesSummary([])).toBe("no rules yet");
    expect(RULES_NOTE).toBe("A long list makes each rule count for less. Keep the ones that matter most.");
  });
  it("sums up a category in one line", () => {
    expect(categorySummary({ fields: skinFields, rules: skinRules, conceptCount: 6, clipCount: 4 })).toBe("9 details · 3 change between ideas · 5 rules · 6 concepts · 4 with a video");
    expect(categorySummary({ fields: [skinFields[0]], rules: [], conceptCount: 1, clipCount: 0 })).toBe("1 detail · none change between ideas · no rules yet · 1 concept · none with a video");
    expect(categorySummary({ fields: skinFields, rules: skinRules, conceptCount: 0, clipCount: 0 })).toBe("9 details · 3 change between ideas · 5 rules · no concepts yet");
  });
  it("sums up a concept in one line", () => {
    expect(conceptSummary(nightRoutine)).toBe("20 s · person · voice · 2 shots");
    expect(conceptSummary({ ...nightRoutine, onScreen: "hands", sound: "music" })).toBe("20 s · hands only · music only · 2 shots");
    expect(conceptSummary({ ...nightRoutine, onScreen: "none", beats: [nightRoutine.beats[0]] })).toBe("20 s · nobody · voice · 1 shot");
  });
});
