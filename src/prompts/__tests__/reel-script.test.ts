import { describe, expect, it } from "vitest";
import { reel } from "@/lib/reels/__tests__/fixtures";
import { REEL_SCRIPT_SYSTEM, buildScriptUser, rawScriptSchema, reelScriptPrompt } from "../reel-script";

const input = { reel: reel({ story: "My sister before her wedding" }), maySay: ["Dermatologist tested", "Fragrance free"],
  rules: ["If it goes on the face, show the face.", "Only what a camera can see."], details: [{ name: "What it is", value: "A night cream" }] };
const user = buildScriptUser(input);

describe("the script prompt", () => {
  it("gives the model every shot, what the reel may say, the rules and the product's details", () => {
    for (const line of input.maySay) expect(user).toContain(line);
    for (const rule of input.rules) expect(user).toContain(rule);
    for (const shot of input.reel.shots) expect(user).toContain(shot.text.happens);
    expect(user).toContain("What it is: A night cream");
    expect(user).toContain("My sister before her wedding");
    expect(user).toContain("6 shots");
  });
  it("says to claim nothing when the product has nothing it may say", () => {
    expect(REEL_SCRIPT_SYSTEM).toContain("claims nothing");
    expect(buildScriptUser({ ...input, maySay: [] })).toContain("nothing: the lines claim nothing about the product");
  });
  it("never mentions the brand, and asks for about 20 seconds", () => {
    expect(`${REEL_SCRIPT_SYSTEM}\n${user}`.toLowerCase()).not.toContain("brand");
    expect(REEL_SCRIPT_SYSTEM).toContain("about 20");
  });
  it("accepts the shape it asks for", () => {
    expect(rawScriptSchema.parse({ shots: [{ seconds: 3, sound: "s", line: "l", speaker: "p" }] }).shots).toHaveLength(1);
    expect(reelScriptPrompt).toEqual({ id: "reel-script", version: "1.2.0", model: "gemini-3.8-flash" });
  });

  it("gives the writer a pace to keep, in numbers (D719)", () => {
    expect(REEL_SCRIPT_SYSTEM).toContain("a voice says about 2.5 words a second");
    expect(REEL_SCRIPT_SYSTEM).toContain("a 1-second shot holds at most 2 words, a 2-second shot 5");
    expect(REEL_SCRIPT_SYSTEM).toContain("All the lines together hold at most 50 words.");
  });

  it("puts the shots before a rule (D718)", () => {
    expect(REEL_SCRIPT_SYSTEM).toContain("The shots come first: never reorder them or change what happens in one to fit a rule.");
  });
});
