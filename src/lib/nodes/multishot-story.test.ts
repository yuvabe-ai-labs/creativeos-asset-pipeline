import { describe, it, expect } from "vitest";
import { storyForCuts, storyBlock, onScreenLine, scriptShotLine } from "./multishot-story";

// The ICICI reel on staging: every shot calls Papa "he"; S2 names only "one vendor".
const scriptShots = [
  { label: "S1", text: "balcony, morning tea. His daughter sits beside him and shows him a phone." },
  { label: "S2", text: "one vegetable stall, one vendor. He holds the phone in both hands, scans the stall's QR board." },
  { label: "S3", text: "Close-up on Papa's phone screen." },
];
const people = {
  cast: [{ id: "papa", name: "Papa", isLead: true }, { id: "daughter", name: "Daughter", isLead: false }, { id: "vendor", name: "Vendor", isLead: false }],
  onScreen: [["papa", "daughter"], ["papa", "vendor"], ["papa"]],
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
