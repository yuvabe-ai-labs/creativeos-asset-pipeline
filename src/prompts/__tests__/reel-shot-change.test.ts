import { describe, expect, it } from "vitest";
import { REEL_SHOT_CHANGE_SYSTEM, reelShotChangePrompt } from "../reel-shot-change";

describe("reel-shot-change prompt", () => {
  it("never refuses a note for a rule: the person decides (D717, D718)", () => {
    expect(REEL_SHOT_CHANGE_SYSTEM).toContain("what they ask the shot to show is never a broken rule");
    expect(REEL_SHOT_CHANGE_SYSTEM).toContain("Never refuse because of a rule.");
    expect(REEL_SHOT_CHANGE_SYSTEM).not.toContain("it breaks a rule");
    expect(reelShotChangePrompt.version).toBe("1.1.0");
  });
  it("still refuses a claim the product may not make, another shot, or a change of the shot's job or length", () => {
    expect(REEL_SHOT_CHANGE_SYSTEM).toContain("adds a claim the product may not make, asks for another shot, or asks to change the shot's job or length");
  });
});
