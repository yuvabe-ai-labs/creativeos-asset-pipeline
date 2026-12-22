import { describe, it, expect } from "vitest";
import type { ScriptPeople } from "@/lib/db/scripts";
import { storyForCuts, storyBlock, onScreenLine, scriptShotLine, reelTypeBlock, placeSequenceVoiceover, isOffScreenSpeaker, voPlacement } from "./multishot-story";

// The ICICI reel on staging: every shot calls Papa "he"; S2 names only "one vendor".
const scriptShots = [
  { label: "S1", text: "balcony, morning tea. His daughter sits beside him and shows him a phone." },
  { label: "S2", text: "one vegetable stall, one vendor. He holds the phone in both hands, scans the stall's QR board." },
  { label: "S3", text: "Close-up on Papa's phone screen." },
];
const people: ScriptPeople = {
  cast: [{ id: "papa", name: "Papa", isLead: true, manner: "", description: "", avatarId: null, look: "", voice: "" }, { id: "daughter", name: "Daughter", isLead: false, manner: "", description: "", avatarId: null, look: "", voice: "" }, { id: "vendor", name: "Vendor", isLead: false, manner: "", description: "", avatarId: null, look: "", voice: "" }],
  onScreen: [["papa", "daughter"], ["papa", "vendor"], ["papa"]],
  scriptType: null,
};

describe("storyForCuts (D621)", () => {
  it("gives the purpose, the shots just before, and who is on screen with the lead marked", () => {
    const s = storyForCuts({ cutIds: ["c2"], shotIndexes: [1], scriptShots, purpose: " A retired man learns to pay by phone. ", people });
    expect(s.purpose).toBe("A retired man learns to pay by phone.");
    expect(s.before).toEqual([scriptShots[0]]);
    expect(s.onScreen).toEqual({ c2: ["Papa (the lead)", "Vendor"] });
  });
  it("shows at most two shots before, and none for a sequence that starts the script", () => {
    expect(storyForCuts({ cutIds: ["c3"], shotIndexes: [2], scriptShots: [...scriptShots, ...scriptShots], purpose: "", people: null }).before.map((x) => x.label)).toEqual(["S1", "S2"]);
    expect(storyForCuts({ cutIds: ["c1"], shotIndexes: [0], scriptShots, purpose: "", people: null }).before).toEqual([]);
  });
  it("says nothing about who is on screen without a saved script, or for a cut with no script shot", () => {
    expect(storyForCuts({ cutIds: ["c2"], shotIndexes: [1], scriptShots, purpose: "", people: null }).onScreen).toEqual({});
    expect(storyForCuts({ cutIds: ["c2", "extra"], shotIndexes: [1], scriptShots, purpose: "", people }).onScreen).toEqual({ c2: ["Papa (the lead)", "Vendor"] });
    expect(storyForCuts({ cutIds: ["c9"], shotIndexes: [9], scriptShots, purpose: "", people }).onScreen).toEqual({});
  });
  it("matches the saved script's shot by the canvas shot's label", () => {
    const relabelled = [{ label: "S3", text: "x" }];
    expect(storyForCuts({ cutIds: ["c"], shotIndexes: [0], scriptShots: relabelled, purpose: "", people }).onScreen).toEqual({ c: ["Papa (the lead)"] });
  });
});

describe("storyBlock and onScreenLine (D621)", () => {
  const s = storyForCuts({ cutIds: ["c2"], shotIndexes: [1], scriptShots, purpose: "A retired man learns to pay by phone.", people });
  it("writes the context block, and nothing when there is no story", () => {
    expect(storyBlock(s)).toBe("Story context (to read, never to write; it says who the shots follow):\nThe reel: A retired man learns to pay by phone.\nThe script shots just before these:\nS1: balcony, morning tea. His daughter sits beside him and shows him a phone.");
    expect(storyBlock({ purpose: "", before: [], onScreen: {} })).toBe("");
  });
  it("writes the on-screen line, and says so when no one is on screen", () => {
    expect(onScreenLine(s, "c2")).toBe("  On screen (from the script): Papa (the lead), Vendor");
    expect(onScreenLine({ ...s, onScreen: { c2: [] } }, "c2")).toBe("  On screen (from the script): no one (no person in this shot)");
    expect(onScreenLine(s, "other")).toBe("");
  });
});

describe("script shot labels (D622)", () => {
  it("marks each cut with the script shot it came from", () => {
    const s = storyForCuts({ cutIds: ["c2", "extra"], shotIndexes: [1], scriptShots, purpose: "", people: null });
    expect(s.labels).toEqual({ c2: "S2" });
    expect(scriptShotLine(s, "c2")).toBe("  Script shot: S2");
    expect(scriptShotLine(s, "extra")).toBe("");
  });
});

describe("reelTypeBlock (D623)", () => {
  const typed: ScriptPeople = {
    ...people,
    cast: people.cast.map((c) => (c.id === "papa" ? { ...c, manner: "Seated, calm, small hand gestures." } : c.id === "vendor" ? { ...c, manner: "Busy, quick." } : c)),
    scriptType: "founder-led",
  };
  it("gives the type's rules and the manners of the people on screen in these shots", () => {
    const s = storyForCuts({ cutIds: ["c3"], shotIndexes: [2], scriptShots, purpose: "", people: typed });
    const block = reelTypeBlock(s);
    expect(block).toContain("This reel is Founder-led.");
    expect(block).toContain("shows the lead speaking and nothing else");
    expect(block).toContain("- Papa: Seated, calm, small hand gestures.");
    expect(block).not.toContain("Vendor");
  });
  it("falls back to the lead's manner when the script does not say who is on screen", () => {
    const s = storyForCuts({ cutIds: ["c9"], shotIndexes: [9], scriptShots, purpose: "", people: typed });
    expect(s.manners).toEqual([{ name: "Papa", manner: "Seated, calm, small hand gestures." }]);
  });
  it("is empty for a script with no type and no manners", () => {
    expect(reelTypeBlock(storyForCuts({ cutIds: ["c2"], shotIndexes: [1], scriptShots, purpose: "", people }))).toBe("");
    expect(reelTypeBlock(storyForCuts({ cutIds: ["c2"], shotIndexes: [1], scriptShots, purpose: "", people: null }))).toBe("");
  });
});

describe("placeSequenceVoiceover (D629)", () => {
  const line = (speaker: string) => ({ text: "Changing what we eat is hard.", speaker });
  const story = (onScreen: Record<string, string[]>, castNames = ["James", "Asha"]) => ({ purpose: "", before: [], onScreen, castNames });

  it("marks a named speaker off-screen when nobody is on screen in any shot", () => {
    expect(placeSequenceVoiceover([line("James Joseph")], story({ c1: [], c2: [] }), ["c1", "c2"])).toEqual([{ ...line("James Joseph"), offScreen: true }]);
  });
  it("marks a cast member off-screen when only others are on screen", () => {
    expect(placeSequenceVoiceover([line("James")], story({ c1: ["Asha (the lead)"] }), ["c1"])?.[0].offScreen).toBe(true);
  });
  it("keeps a speaker who is on screen in some shot, by full or first name", () => {
    expect(placeSequenceVoiceover([line("James Joseph")], story({ c1: [], c2: ["James (the lead)"] }), ["c1", "c2"])?.[0].offScreen).toBeUndefined();
  });
  it("keeps the lines as they are when the script does not say who is on screen in every shot", () => {
    const lines = [line("James")];
    expect(placeSequenceVoiceover(lines, story({ c1: [] }), ["c1", "c2"])).toEqual(lines);
  });
  it("keeps a speaker the cast does not name when someone is on screen, and the narrator", () => {
    const out = placeSequenceVoiceover([line("The founder"), line("narrator")], story({ c1: ["Asha"] }), ["c1"]);
    expect(out?.map((l) => l.offScreen)).toEqual([undefined, undefined]);
  });
});

describe("the speaker list's placement (D640)", () => {
  const line = (speaker: string, over = {}) => ({ text: "It isn't easy.", speaker, ...over });
  const story = (onScreen: Record<string, string[]>) => ({ purpose: "", before: [], onScreen, castNames: ["James", "Asha"] });

  it("gives the browser the same answer the request gets", () => {
    const placement = voPlacement(story({ c1: [] }), ["c1"]);
    expect(isOffScreenSpeaker("James", placement)).toBe(true);
    expect(isOffScreenSpeaker("narrator", placement)).toBe(false);
    expect(isOffScreenSpeaker("James", voPlacement(story({ c1: ["James (the lead)"] }), ["c1"]))).toBe(false);
    expect(voPlacement(story({}), ["c1"])).toBeNull();
  });

  it("keeps a line the operator placed by hand, either way", () => {
    const placed = [line("James", { placed: true }), line("Asha", { placed: true, offScreen: true })];
    expect(placeSequenceVoiceover(placed, story({ c1: [] }), ["c1"])).toEqual(placed);
    expect(placeSequenceVoiceover([line("Asha", { placed: true, offScreen: true })], story({ c1: ["Asha"] }), ["c1"])?.[0].offScreen).toBe(true);
  });

  it("works an unplaced line out again from the shots, dropping a stale flag", () => {
    expect(placeSequenceVoiceover([line("James", { offScreen: true })], story({ c1: ["James"] }), ["c1"])?.[0].offScreen).toBeUndefined();
  });
});

