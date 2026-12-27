import { describe, expect, it } from "vitest";
import { paceWarning, tooLongToSay, wordCount, wordsThatFit } from "../pace";

describe("how much can be said in a shot", () => {
  it("counts words and what fits at 2.5 words a second", () => {
    expect(wordCount("  It leaves a natural,  dewy glow. ")).toBe(6);
    expect(wordCount("")).toBe(0);
    expect([1, 2, 3, 4].map(wordsThatFit)).toEqual([2, 5, 7, 10]);
  });
  it("finds a line too long for its shot, never an empty line or an unwritten shot", () => {
    expect(tooLongToSay("It leaves a natural, dewy glow in the light.", 1)).toBe(true);
    expect(tooLongToSay("This is my sunscreen.", 2)).toBe(false);
    expect(tooLongToSay("", 1)).toBe(false);
    expect(tooLongToSay("Any words at all here", 0)).toBe(false);
  });
  it("says so in plain words", () => {
    expect(paceWarning("It leaves a natural, dewy glow in the light.", 1)).toBe("Too long to say in 1 s: 9 words, about 2 fit.");
    expect(paceWarning("Glow.", 1)).toBeNull();
  });
});
