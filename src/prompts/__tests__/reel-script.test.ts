import { describe, expect, it } from "vitest";
import { REEL_SOUND_RULE } from "../reel-sound-rule";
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
    expect(reelScriptPrompt).toEqual({ id: "reel-script", version: "1.4.0", model: "gemini-3.8-flash" });
  });

  it("hands the writer the reel's story in one line, when the idea has one (D720)", () => {
    expect(buildScriptUser({ ...input, reel: { ...input.reel, premise: "She is outside all day, but every sunscreen leaves her face white, so she had stopped wearing one, until this." } })).toContain("Its story in one line: She is outside all day, but every sunscreen leaves her face white, so she had stopped wearing one, until this.");
    expect(buildScriptUser(input)).not.toContain("Its story in one line");
    expect(REEL_SCRIPT_SYSTEM).toContain("the spoken lines tell that story, in order, in the person's own voice");
  });

  it("gives the writer a pace to keep, in numbers (D719)", () => {
    expect(REEL_SCRIPT_SYSTEM).toContain("a voice says about 2.5 words a second");
    expect(REEL_SCRIPT_SYSTEM).toContain("a 1-second shot holds at most 2 words, a 2-second shot 5");
    expect(REEL_SCRIPT_SYSTEM).toContain("All the lines together hold at most 50 words.");
  });

  it("puts the shots before a rule (D718)", () => {
    expect(REEL_SCRIPT_SYSTEM).toContain("The shots come first: never reorder them or change what happens in one to fit a rule.");
  });
  it("a shot's sound is what is really heard, never music: the clip is made with no music (D731)", () => {
    expect(REEL_SCRIPT_SYSTEM).toContain(REEL_SOUND_RULE);
    expect(REEL_SCRIPT_SYSTEM).not.toContain("(room sound, music, an action)");
    expect(REEL_SOUND_RULE).toContain("Never music");
  });
});
