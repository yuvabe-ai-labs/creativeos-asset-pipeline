import { describe, expect, it } from "vitest";
import type { HeardWord } from "../../schema";
import { checkCaptions, namesOf } from "../check";

// Words 0.4 s apart, each 0.3 s long: three to a line, every line well over a third of a second.
const said = (text: string, from = 0): HeardWord[] => text.split(" ").map((t, i) => ({ text: t, start: from + i * 0.4, end: from + i * 0.4 + 0.3 }));
const CLIP = 20;

describe("the check on a reel's captions", () => {
  it("clean captions have nothing to say", () => {
    expect(checkCaptions({ words: said("soft skin every day"), strangers: [], clipSeconds: CLIP })).toEqual({ faults: [], notes: [] });
  });
  it("a word that is not in the script is found and named, without its punctuation", () => {
    const { faults } = checkCaptions({ words: said("soft um, skin"), strangers: [1], clipSeconds: CLIP });
    expect(faults).toEqual([{ key: "not-in-script", text: 'The captions say "um", which is not in the script.' }]);
  });
  it("several words are one line", () => {
    const { faults } = checkCaptions({ words: said("um soft honestly skin"), strangers: [0, 2], clipSeconds: CLIP });
    expect(faults).toEqual([{ key: "not-in-script", text: 'The captions say "um" and "honestly", which are not in the script.' }]);
  });
  it("names at most three, then counts the rest", () => {
    const five = checkCaptions({ words: said("a b c d e f"), strangers: [0, 1, 2, 3, 4], clipSeconds: CLIP });
    expect(five.faults[0].text).toBe('The captions say "a", "b", "c" and 2 more words, which are not in the script.');
    const four = checkCaptions({ words: said("a b c d e f"), strangers: [0, 1, 2, 3], clipSeconds: CLIP });
    expect(four.faults[0].text).toBe('The captions say "a", "b", "c" and 1 more word, which are not in the script.');
  });
  it("a word said twice is named once", () => {
    expect(namesOf(said("Um soft um."), [0, 2])).toEqual(["Um"]);
    // A Hindi word keeps its last vowel sign.
    expect(namesOf(said("नमस्ते, दोस्तों"), [0])).toEqual(["नमस्ते"]);
  });
  it("a caption on screen too briefly is only noted, in the singular and the plural", () => {
    const blink = (start: number): HeardWord => ({ text: "Wow.", start, end: start + 0.1 });
    const next = (start: number): HeardWord => ({ text: "soft", start, end: start + 0.3 });
    const one = checkCaptions({ words: [blink(1), next(1.2), ...said("skin every day", 3)], strangers: [], clipSeconds: CLIP });
    expect(one).toEqual({ faults: [], notes: [{ key: "too-brief", text: "One caption is on screen too briefly to read." }] });
    const two = checkCaptions({ words: [blink(1), next(1.2), blink(3), next(3.2), ...said("skin every day", 6)], strangers: [], clipSeconds: CLIP });
    expect(two.notes).toEqual([{ key: "too-brief", text: "2 captions are on screen too briefly to read." }]);
  });
});
