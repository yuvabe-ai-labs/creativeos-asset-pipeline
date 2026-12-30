import { describe, expect, it } from "vitest";
import { REEL_SOUND_RULE } from "../reel-sound-rule";
import { REEL_SHOT_CHANGE_SYSTEM, reelShotChangePrompt } from "../reel-shot-change";

describe("reel-shot-change prompt", () => {
  it("never refuses a note for a rule: the person decides (D717, D718)", () => {
    expect(REEL_SHOT_CHANGE_SYSTEM).toContain("what they ask the shot to show is never a broken rule");
    expect(REEL_SHOT_CHANGE_SYSTEM).toContain("Never refuse because of a rule.");
    expect(REEL_SHOT_CHANGE_SYSTEM).not.toContain("it breaks a rule");
    expect(reelShotChangePrompt.version).toBe("1.2.0");
  });
  it("still refuses a claim the product may not make, another shot, or a change of the shot's job or length", () => {
    expect(REEL_SHOT_CHANGE_SYSTEM).toContain("adds a claim the product may not make, asks for another shot, or asks to change the shot's job or length");
  });
  it("a changed shot's sound is what is really heard, never music, whatever the note asks (D731)", () => {
    expect(REEL_SHOT_CHANGE_SYSTEM).toContain(REEL_SOUND_RULE);
  });
});
