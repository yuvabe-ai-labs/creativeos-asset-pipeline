import { describe, expect, it } from "vitest";
import { buildLines, fitScale } from "../../../../../public/reel-finish/captions.mjs";
import { STYLE_RULES } from "../../../../../public/reel-finish/styles.mjs";

// The rules the finish page breaks and sizes caption lines by (D726: code decides). The page, the
// worker's browser and this test all load the same file.
const w = (text: string, start: number, end: number) => ({ text, start, end });
const spans = (lines: Array<{ from: number; to: number }>) => lines.map((l) => [l.from, l.to]);

describe("where a caption line breaks", () => {
  it("ends a line at a sentence end", () => {
    expect(spans(buildLines([w("with", 2.08, 2.32), w("this.", 2.32, 2.8), w("Dealing", 2.8, 3.2)], 20))).toEqual([[0, 1], [2, 2]]);
  });
  it("ends a line at a pause longer than 0.28 s", () => {
    expect(buildLines([w("skin", 17.1, 17.5), w("find", 18.16, 18.6)], 20)).toHaveLength(2);
  });
  it("ends a line at three words", () => {
    expect(spans(buildLines([w("a", 0, 0.1), w("b", 0.1, 0.2), w("c", 0.2, 0.3), w("d", 0.3, 0.4)], 20))).toEqual([[0, 2], [3, 3]]);
  });
  it("ends a line once it holds 18 characters", () => {
    expect(spans(buildLines([w("stubborn", 0, 0.4), w("pigmentation", 0.4, 0.9), w("used", 0.9, 1.1)], 20))).toEqual([[0, 1], [2, 2]]);
  });
  it("no words, no lines", () => expect(buildLines([], 20)).toEqual([]));
  const six = [w("a", 0, 0.1), w("b", 0.1, 0.2), w("c", 0.2, 0.3), w("d", 0.3, 0.4), w("e", 0.4, 0.5), w("f", 0.5, 0.6)];
  it("Slam's limits give one word a line", () => {
    expect(spans(buildLines(six, 20, STYLE_RULES.slam))).toEqual([[0, 0], [1, 1], [2, 2], [3, 3], [4, 4], [5, 5]]);
  });
  it("Karaoke's limits give up to five words a line", () => {
    expect(spans(buildLines(six, 20, STYLE_RULES.karaoke))).toEqual([[0, 4], [5, 5]]);
  });
});

describe("how long a caption line stays", () => {
  it("starts with its first word", () => expect(buildLines([w("Hi.", 1, 1.4)], 20)[0].start).toBe(1));
  it("stays 0.45 s after its last word", () => expect(buildLines([w("Hi.", 1, 1.4)], 20)[0].end).toBeCloseTo(1.85));
  it("gives way to the next line", () => expect(buildLines([w("Hi.", 1, 1.4), w("Yes.", 1.5, 1.9)], 20)[0].end).toBeCloseTo(1.48));
  it("never outlasts the clip", () => expect(buildLines([w("Purplle.", 19.12, 19.92)], 20)[0].end).toBeCloseTo(19.98));
});

describe("how small a caption line may go", () => {
  it("a line that fits is not changed", () => expect(fitScale({ widestWord: 400, rows: 1, lineWidth: 700 })).toBe(1));
  it("a word too wide is made to fit", () => expect(fitScale({ widestWord: 1200, rows: 1, lineWidth: 1200 })).toBeCloseTo(0.8));
  it("three rows become two", () => expect(fitScale({ widestWord: 500, rows: 3, lineWidth: 2400 })).toBeCloseTo(0.8));
  it("never below 55%", () => expect(fitScale({ widestWord: 3000, rows: 1, lineWidth: 3000 })).toBe(0.55));
});
