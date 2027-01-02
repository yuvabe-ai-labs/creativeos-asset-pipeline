import { describe, expect, it } from "vitest";
import { END, END_KINDS, END_LIMITS, PILL, cleanEndWords, endParts, endSpan, needsPlate } from "../../../../../public/reel-finish/end.mjs";

// The end card's rules (D740). The numbers are written out.

describe("where the end card is", () => {
  it("has the three looks and the spec's times and lengths", () => {
    expect(END_KINDS).toEqual(["over", "card", "full"]);
    expect(END).toEqual({ overSeconds: 3, afterSeconds: 2.6 });
    expect(END_LIMITS).toEqual({ line: 40, button: 24, where: 32 });
  });
  it("over the last shot shows for the last 3 seconds and adds no length", () => {
    expect(endSpan("over", 20)).toEqual({ start: 17, seconds: 3, total: 20 });
  });
  it("over a clip shorter than 3 seconds shows for the whole clip", () => {
    expect(endSpan("over", 2)).toEqual({ start: 0, seconds: 2, total: 2 });
  });
  it("a card or a full page starts when the clip ends and plays for 2.6 seconds", () => {
    for (const kind of ["card", "full"]) expect(endSpan(kind, 20)).toEqual({ start: 20, seconds: 2.6, total: 22.6 });
  });
  it("anything else is no end card", () => {
    for (const kind of ["none", "banana", ""]) expect(endSpan(kind, 20)).toEqual({ start: 0, seconds: 0, total: 20 });
  });
  it("the pill is the widest it can be, near the top of the frame", () => {
    expect(PILL).toEqual({ x: 60, y: 250, w: 960, h: 132 });
  });
});

describe("cleaning the words", () => {
  const words = (over: object = {}) => ({ line: "Glow", button: "Shop now", where: "example.com", ...over });

  it("trims, and makes line breaks and runs of space one space", () => {
    expect(cleanEndWords({ line: " Glow  starts\ntonight ", button: "Shop\r\nnow", where: "" }))
      .toEqual({ line: "Glow starts tonight", button: "Shop now", where: "" });
  });
  it("lets each field be exactly as long as its limit", () => {
    const full = { line: "a".repeat(40), button: "b".repeat(24), where: "c".repeat(32) };
    expect(cleanEndWords(full)).toEqual(full);
  });
  it("is null when any field is over its limit", () => {
    expect(cleanEndWords(words({ line: "a".repeat(41) }))).toBeNull();
    expect(cleanEndWords(words({ button: "b".repeat(25) }))).toBeNull();
    expect(cleanEndWords(words({ where: "c".repeat(33) }))).toBeNull();
  });
  it("counts the length after trimming", () => {
    expect(cleanEndWords(words({ line: `  ${"a".repeat(40)}\n` }))?.line).toBe("a".repeat(40));
  });
  it("reads a missing or non-string field as empty", () => {
    expect(cleanEndWords({ button: 7, where: null })).toEqual({ line: "", button: "", where: "" });
  });
  it("is null for anything that is not an object", () => {
    for (const value of [null, undefined, "Shop now", 3, ["Glow"]]) expect(cleanEndWords(value)).toBeNull();
  });
});

describe("what a look draws", () => {
  const w = { line: "Glow starts tonight", button: "Shop now", where: "example.com" };

  it("over the last shot: the button only", () => expect(endParts("over", w)).toEqual({ line: "", button: "Shop now", where: "" }));
  it("a card or a full page: all the words", () => {
    for (const kind of ["card", "full"]) expect(endParts(kind, w)).toEqual(w);
  });
  it("leaves an empty word empty", () => expect(endParts("card", { ...w, where: "" })).toEqual({ ...w, where: "" }));
  it("draws nothing for no end card", () => expect(endParts("none", w)).toEqual({ line: "", button: "", where: "" }));
});

describe("whether a logo needs the dark plate", () => {
  const CLEAR = [0, 0, 0, 0];
  const grey = (v: number) => [v, v, v, 255];
  const pixels = (...list: number[][]) => Uint8ClampedArray.from(list.flat());

  it("not when nothing is visible", () => {
    expect(needsPlate(pixels(CLEAR, CLEAR))).toBe(false);
    expect(needsPlate(pixels([255, 255, 255, 127]))).toBe(false);
    expect(needsPlate(pixels())).toBe(false);
  });
  it("not for an opaque picture: its own background shows it", () => expect(needsPlate(pixels(grey(255), grey(255)))).toBe(false));
  it("for white strokes on transparent", () => expect(needsPlate(pixels(grey(255), CLEAR, CLEAR))).toBe(true));
  it("not for black strokes on transparent", () => expect(needsPlate(pixels(grey(0), CLEAR, CLEAR))).toBe(false));
  it("from a mean luminance of 0.75 up", () => {
    // Grey 224 is a luminance of 0.745, grey 225 of 0.753.
    expect(needsPlate(pixels(grey(224), CLEAR))).toBe(false);
    expect(needsPlate(pixels(grey(225), CLEAR))).toBe(true);
  });
  it("takes the mean over the visible pixels only", () => {
    // White and black average 0.5; the clear pixels do not count.
    expect(needsPlate(pixels(grey(255), grey(0), CLEAR))).toBe(false);
    expect(needsPlate(pixels(grey(255), grey(255), grey(255), grey(0), CLEAR))).toBe(true);
  });
});
