import { describe, expect, it } from "vitest";
import { REEL_SOUND_RULE } from "../reel-sound-rule";
import { reel } from "@/lib/reels/__tests__/fixtures";
import { REEL_SHOT_ADD_SYSTEM, buildAddUser, rawShotAddSchema, reelShotAddPrompt } from "../reel-shot-add";

const r = reel({ shots: [1, 2, 3, 4, 5].map((n) => ({ ...reel().shots[0], id: `s${n}`, position: n - 1, text: { ...reel().shots[0].text, line: `Line number ${n}` } })) });
const input = { reel: r, maySay: ["Dermatologist tested"], rules: ["If it goes on the face, show the face."], details: [{ name: "What it is", value: "A night cream" }] };
const at = (n: number) => buildAddUser({ ...input, at: n, note: "A close-up of the lid" });

describe("the new shot prompt", () => {
  it("says where the new shot goes", () => {
    expect(at(2)).toContain("The new shot goes between shot 2 and shot 3.");
    expect(at(0)).toContain("The new shot goes first, before shot 1.");
    expect(at(5)).toContain("The new shot goes last, after shot 5.");
  });
  it("never refuses a shot for a rule or for where it goes: the person decides (D717, D718)", () => {
    expect(REEL_SHOT_ADD_SYSTEM).toContain("where they put the shot and what they ask it to show are never a broken rule");
    expect(REEL_SHOT_ADD_SYSTEM).toContain("Never refuse because of a rule, or because of where the shot goes.");
    expect(REEL_SHOT_ADD_SYSTEM).not.toContain("it breaks a rule");
    expect(reelShotAddPrompt.version).toBe("1.2.0");
  });
  it("gives the note, every shot's line, what may be said and the rules", () => {
    const user = at(2);
    expect(user).toContain("A close-up of the lid");
    for (let n = 1; n <= 5; n++) expect(user).toContain(`Line number ${n}`);
    expect(user).toContain("Its 5 shots, in order:");
    expect(user).toContain("Dermatologist tested");
    expect(user).toContain("If it goes on the face, show the face.");
  });
  it("states the speaking pace and names its prompt", () => {
    expect(REEL_SHOT_ADD_SYSTEM).toContain("about 2.5 words a second");
    expect(reelShotAddPrompt.id).toBe("reel-shot-add");
    expect(rawShotAddSchema.safeParse({}).success).toBe(false);
  });
  it("a new shot's sound is what is really heard, never music (D731)", () => {
    expect(REEL_SHOT_ADD_SYSTEM).toContain(REEL_SOUND_RULE);
  });
});
