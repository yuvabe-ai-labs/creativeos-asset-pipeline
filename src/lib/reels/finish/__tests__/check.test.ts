import { describe, expect, it } from "vitest";
import type { HeardWord } from "../../schema";
import { checkCaptions } from "../check";

// Words 0.4 s apart, each 0.3 s long: three to a line, every line well over a third of a second.
const said = (text: string, from = 0): HeardWord[] => text.split(" ").map((t, i) => ({ text: t, start: from + i * 0.4, end: from + i * 0.4 + 0.3 }));
const CLIP = 20;

describe("the check on a reel's captions", () => {
  it("clean captions pass with nothing to say", () => {
    expect(checkCaptions({ words: said("soft skin every day"), strangers: [], clipSeconds: CLIP })).toEqual({ faults: [], notes: [] });
  });
  it("a word that is not in the script stops the reel and is named", () => {
    const { faults } = checkCaptions({ words: said("soft um, skin"), strangers: [1], clipSeconds: CLIP });
    expect(faults).toEqual([{ key: "not-in-script", text: 'A caption says "um", which is not in the script.' }]);
  });
  it("names at most three, then counts the rest", () => {
    const { faults } = checkCaptions({ words: said("a b c d e f"), strangers: [0, 1, 2, 3, 4], clipSeconds: CLIP });
    expect(faults.map((f) => f.text)).toEqual([
      'A caption says "a", which is not in the script.', 'A caption says "b", which is not in the script.', 'A caption says "c", which is not in the script.',
      "and 2 more",
    ]);
    expect(faults.every((f) => f.key === "not-in-script")).toBe(true);
  });
  it("a word said twice is named once", () => {
    const { faults } = checkCaptions({ words: said("um soft um"), strangers: [0, 2], clipSeconds: CLIP });
    expect(faults).toHaveLength(1);
  });
  it("a caption whose words run past the end of the clip stops the reel, once", () => {
    const { faults } = checkCaptions({ words: said("soft skin every day", 19), strangers: [], clipSeconds: CLIP });
    expect(faults).toEqual([{ key: "past-the-end", text: "A caption runs past the end of the clip." }]);
    // A word that ends a breath after the clip is the speech service's rounding, not a fault.
    expect(checkCaptions({ words: [{ text: "skin", start: 19.5, end: 20.04 }], strangers: [], clipSeconds: CLIP }).faults).toEqual([]);
  });
  it("a caption on screen too briefly is let through and noted, in the singular and the plural", () => {
    const blink = (start: number): HeardWord => ({ text: "Wow.", start, end: start + 0.1 });
    const next = (start: number): HeardWord => ({ text: "soft", start, end: start + 0.3 });
    const one = checkCaptions({ words: [blink(1), next(1.2), ...said("skin every day", 3)], strangers: [], clipSeconds: CLIP });
    expect(one).toEqual({ faults: [], notes: [{ key: "too-brief", text: "One caption is on screen too briefly to read." }] });
    const two = checkCaptions({ words: [blink(1), next(1.2), blink(3), next(3.2), ...said("skin every day", 6)], strangers: [], clipSeconds: CLIP });
    expect(two.notes).toEqual([{ key: "too-brief", text: "2 captions are on screen too briefly to read." }]);
  });
});
