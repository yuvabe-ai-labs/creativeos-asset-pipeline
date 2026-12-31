import { describe, expect, it } from "vitest";
import type { HeardWord } from "../../schema";
import { checkCaptions, namesOf } from "../check";

// Words 0.4 s apart, each 0.3 s long: three to a line, every line well over a third of a second.
const said = (text: string, from = 0): HeardWord[] => text.split(" ").map((t, i) => ({ text: t, start: from + i * 0.4, end: from + i * 0.4 + 0.3 }));
const CLIP = 20;

describe("the check on a reel's captions", () => {
  it("clean captions have nothing to say", () => {
    expect(checkCaptions({ words: said("soft skin every day"), clipSeconds: CLIP })).toEqual({ notes: [] });
  });
  it("a word is named without its punctuation, and once however often it was said", () => {
    expect(namesOf(said("soft um, skin"), [1])).toEqual(["um"]);
    expect(namesOf(said("Um soft um."), [0, 2])).toEqual(["Um"]);
    // A Hindi word keeps its last vowel sign.
    expect(namesOf(said("नमस्ते, दोस्तों"), [0])).toEqual(["नमस्ते"]);
  });
  it("a caption on screen too briefly is only noted, in the singular and the plural", () => {
    const blink = (start: number): HeardWord => ({ text: "Wow.", start, end: start + 0.1 });
    const next = (start: number): HeardWord => ({ text: "soft", start, end: start + 0.3 });
    const one = checkCaptions({ words: [blink(1), next(1.2), ...said("skin every day", 3)], clipSeconds: CLIP });
    expect(one).toEqual({ notes: [{ key: "too-brief", text: "One caption is on screen too briefly to read." }] });
    const two = checkCaptions({ words: [blink(1), next(1.2), blink(3), next(3.2), ...said("skin every day", 6)], clipSeconds: CLIP });
    expect(two.notes).toEqual([{ key: "too-brief", text: "2 captions are on screen too briefly to read." }]);
  });
});
