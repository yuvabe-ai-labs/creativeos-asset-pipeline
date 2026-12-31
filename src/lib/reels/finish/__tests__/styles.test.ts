import { describe, expect, it } from "vitest";
import { buildLines, chooseStressed, tooWide } from "../../../../../public/reel-finish/captions.mjs";
import { STYLE_RULES } from "../../../../../public/reel-finish/styles.mjs";

// Which words of a clip are stressed (D726, D734): a model ranks, this code picks. The page, the
// worker and this test all load the same file.
const words = (texts: string[]) => texts.map((text, i) => ({ text, start: i * 0.2, end: i * 0.2 + 0.15 }));
/** Lines of three words each, by index. */
const threes = (count: number) => Array.from({ length: Math.ceil(count / 3) }, (_, n) => ({ from: n * 3, to: Math.min(count - 1, n * 3 + 2) }));
const ten = words(["My", "night", "routine", "always", "ends", "with", "this", "kojic", "cream", "tonight"]);

describe("each style's line limits", () => {
  it("are the four styles' own", () => {
    expect(STYLE_RULES).toEqual({
      highlight: expect.objectContaining({ maxWords: 3, maxChars: 18, size: 72, where: "low" }),
      karaoke: expect.objectContaining({ maxWords: 5, maxChars: 28, size: 56, where: "low" }),
      slam: expect.objectContaining({ maxWords: 1, maxChars: 14, size: 150, where: "middle" }),
      editorial: expect.objectContaining({ maxWords: 4, maxChars: 24, size: 60, where: "low" }),
    });
  });
});

describe("a word too wide for the frame even at the smallest size", () => {
  it("an everyday word fits in every style", () => {
    for (const rule of Object.values(STYLE_RULES)) expect(tooWide("niacinamide,", rule, true)).toBe(false);
  });
  it("a very long word does not fit in Slam, and still fits in Karaoke", () => {
    expect(tooWide("Dermatologicallytested", STYLE_RULES.slam)).toBe(true);
    expect(tooWide("Dermatologicallytested", STYLE_RULES.karaoke)).toBe(false);
  });
  it("Editorial's stressed word is larger, so it stops fitting sooner", () => {
    const word = "x".repeat(34);
    expect(tooWide(word, STYLE_RULES.editorial, false)).toBe(false);
    expect(tooWide(word, STYLE_RULES.editorial, true)).toBe(true);
  });
});

describe("which words are stressed", () => {
  it("keeps one a line, even when two ranked words share a line", () => {
    expect(chooseStressed([7, 8], threes(10), ten)).toEqual([7]);
  });
  it("skips a small joining word", () => {
    const said = words(["cream", "and", "serum", "for", "the", "night", "every", "single", "day", "now"]);
    expect(chooseStressed([1, 4, 2], threes(10), said)).toEqual([2]);
  });
  it("keeps at most one word in five", () => {
    const twenty = words(Array.from({ length: 20 }, (_, i) => `word${i}`));
    const lines = buildLines(twenty, 20, STYLE_RULES.slam);
    expect(chooseStressed([0, 3, 6, 9, 12, 15, 18], lines, twenty)).toEqual([0, 3, 6, 9]);
  });
  it("a short clip still gets one", () => {
    expect(chooseStressed([2, 0], threes(3), words(["Shop", "on", "Purplle"]))).toEqual([2]);
  });
  it("ignores an index outside the words", () => {
    expect(chooseStressed([42, -1, 1.5, 8], threes(10), ten)).toEqual([8]);
  });
  it("an empty ranking stresses nothing", () => expect(chooseStressed([], threes(10), ten)).toEqual([]));
  it("the same index twice counts once", () => expect(chooseStressed([8, 8, 1], threes(10), ten)).toEqual([1, 8]));
  it("gives the indexes in ascending order", () => expect(chooseStressed([8, 1], threes(10), ten)).toEqual([1, 8]));
});
