import { describe, expect, it } from "vitest";
import { SAFE } from "../../../../../public/reel-finish/captions.mjs";
import { PILL } from "../../../../../public/reel-finish/end.mjs";
import { FRAME, HOME, PLACE, cleanLook, lineRect, placeLines } from "../../../../../public/reel-finish/place.mjs";
import { STYLE_RULES } from "../../../../../public/reel-finish/styles.mjs";

// Where a shot's captions go (D738). The numbers are written out: a 1080 x 1920 frame, captions
// between y 220 and y 1500, a low line's bottom edge at 1500.

const words = (text: string) => text.split(" ").map((t, i) => ({ text: t, start: i * 0.3, end: i * 0.3 + 0.25 }));
const box = <K extends string>(kind: K, x: number, y: number, w: number, h: number) => ({ kind, x, y, w, h });
/** A three-word Highlight line at home, margin included: 554 wide, 119 tall, its bottom edge at 1512. */
const HOME_RECT = { x: 263, y: 1393, w: 554, h: 119 };
const line = (start: number, end: number, from = 0) => ({ from, to: from + 2, start, end });
/** A face right where a low caption sits: the line covers two fifths of it. */
const LOW_FACE = box("face", 300, 1300, 480, 300);

describe("cleaning what a model found in a clip", () => {
  it("keeps a good look as it is", () => {
    const look = { cuts: [2.5, 6], frames: [{ t: 0, found: [box("face", 300, 400, 200, 260)] }, { t: 0.5, found: [] }] };
    expect(cleanLook(look)).toEqual(look);
  });
  it("drops a box with no width, a kind it does not know, and a number that is not one", () => {
    const found = [box("face", 10, 10, 0, 50), box("hand", 10, 10, 50, 50), box("label", NaN, 10, 50, 50), box("product", 10, 10, 50, -4), { kind: "face" }, null, "x", box("label", 20, 30, 40, 50)];
    expect(cleanLook({ cuts: [], frames: [{ t: 1, found }] }).frames).toEqual([{ t: 1, found: [box("label", 20, 30, 40, 50)] }]);
  });
  it("clips a box that reaches past the frame, and drops one that lies outside it", () => {
    const found = [box("face", 1000, 1800, 300, 300), box("product", -50, -20, 100, 100), box("face", 1200, 100, 50, 50)];
    expect(cleanLook({ cuts: [], frames: [{ t: 0, found }] }).frames[0].found).toEqual([box("face", 1000, 1800, 80, 120), box("product", 0, 0, 50, 80)]);
  });
  it("keeps 12 of 40 boxes in a frame, and 80 of 200 frames", () => {
    const many = Array.from({ length: 40 }, (_, i) => box("face", i, i, 10, 10));
    expect(cleanLook({ cuts: [], frames: [{ t: 0, found: many }] }).frames[0].found).toHaveLength(12);
    expect(PLACE.maxBoxes).toBe(12);
    expect(cleanLook({ cuts: [], frames: Array.from({ length: 200 }, (_, i) => ({ t: i / 2, found: [] })) }).frames).toHaveLength(80);
  });
  it("keeps only cut times that are numbers above 0, in order, once each", () => {
    expect(cleanLook({ cuts: [6, 2.5, 0, -1, NaN, "3", Infinity, 2.5], frames: [] }).cuts).toEqual([2.5, 6]);
  });
  it("drops a frame with no time, and reads a frame with no list as nothing found", () => {
    expect(cleanLook({ cuts: [], frames: [{ found: [] }, { t: -1, found: [] }, { t: 2 }, "x", null] }).frames).toEqual([{ t: 2, found: [] }]);
  });
  it("gives an empty look for anything that is not one", () => {
    for (const value of [null, undefined, "x", 3, [], { cuts: "x", frames: 4 }]) expect(cleanLook(value)).toEqual({ cuts: [], frames: [] });
  });
});

describe("a line's rectangle, worked out from its letters", () => {
  it("a short Highlight line is one row, centred, its bottom edge at home plus the margin", () => {
    // 3 words of 3 letters: 3 x 151.2, counted 15% wide (521.64), two gaps of 24 and the backing's 28 = 597.64; 72 x 1.12 + 14 = 94.64 tall.
    const r = lineRect({ from: 0, to: 2 }, words("one two six"), STYLE_RULES.highlight, []);
    expect(PLACE.wide).toBe(1.15);
    expect(r.w).toBeCloseTo(597.64 + 2 * PLACE.margin, 5);
    expect(r.h).toBeCloseTo(94.64 + 2 * PLACE.margin, 5);
    expect(r.x + r.w / 2).toBeCloseTo(540, 5);
    expect(r.y + r.h).toBeCloseTo(HOME.low + PLACE.margin, 5);
    expect(HOME.low).toBe(FRAME.height - SAFE.bottom);
  });
  it("a long Karaoke line takes two rows at the full safe width", () => {
    const r = lineRect({ from: 0, to: 4 }, words("wonderful wonderful wonderful wonderful wonderful"), STYLE_RULES.karaoke, []);
    expect(r.w).toBeCloseTo(960 + 24, 5);
    // Two rows of 56 x 1.12, and half the backing's 80.
    expect(r.h).toBeCloseTo(2 * 56 * 1.12 + 40 + 24, 5);
    expect(r.x).toBeCloseTo(60 - 12, 5);
  });
  it("an Editorial line with a stressed word is taller and wider than the same line without", () => {
    const plain = lineRect({ from: 0, to: 2 }, words("skin that glows"), STYLE_RULES.editorial, []);
    const stressed = lineRect({ from: 0, to: 2 }, words("skin that glows"), STYLE_RULES.editorial, [2]);
    expect(stressed.h).toBeGreaterThan(plain.h);
    expect(stressed.w).toBeGreaterThan(plain.w);
    expect(stressed.y + stressed.h).toBeCloseTo(plain.y + plain.h, 5);
  });
  it("errs large: a line of wide letters that the page wraps to two rows is counted as two", () => {
    // By the style's average letter this Karaoke line is 951 px, one row. Its real words need 915 px
    // of the 880 px inside the backing, so the page draws two rows.
    const r = lineRect({ from: 0, to: 3 }, words("maximum moisture women summer"), STYLE_RULES.karaoke, []);
    expect(r.h).toBeCloseTo(2 * 56 * 1.12 + 40 + 24, 5);
    expect(r.w).toBeCloseTo(960 + 24, 5);
  });
  it("one word never wraps: a long Slam word is one row, shrunk to the safe width, not two", () => {
    const r = lineRect({ from: 0, to: 0 }, words("everything"), STYLE_RULES.slam, []);
    expect(r.h).toBeCloseTo(150 * 1.12 + 24, 5);
    expect(r.w).toBeCloseTo(960 + 24, 5);
  });
  it("only this line's words count, and a Slam word sits mid-frame", () => {
    const all = words("one two six seven eight nine");
    expect(lineRect({ from: 0, to: 2 }, all, STYLE_RULES.highlight, []).w).toBeCloseTo(597.64 + 24, 5);
    const slam = lineRect({ from: 3, to: 3 }, all, STYLE_RULES.slam, []);
    expect(slam.y + slam.h).toBeCloseTo(HOME.middle + PLACE.margin, 5);
    expect(HOME.middle).toBe(1060);
  });
});

describe("placing a clip's captions", () => {
  it("moves a shot's captions up, off a face that is where they sit", () => {
    const out = placeLines({ lines: [line(0.2, 1.5)], rects: [HOME_RECT], look: { cuts: [], frames: [{ t: 0.5, found: [LOW_FACE] }] }, clipSeconds: 8 });
    // Clear of the face once the bottom edge (1512) is at or above 1300: 212 up, so the next step of 20.
    expect(out.perLine).toEqual([{ dy: -220, off: false }]);
    expect(HOME_RECT.y + out.perLine[0].dy).toBeGreaterThanOrEqual(SAFE.top);
    expect(out).toMatchObject({ shots: 1, moved: 1, off: 0 });
  });
  it("leaves them at home when nothing is in the way", () => {
    const look = { cuts: [], frames: [{ t: 0.5, found: [box("face", 300, 400, 480, 500), box("product", 100, 900, 300, 300)] }] };
    const out = placeLines({ lines: [line(0.2, 1.5)], rects: [HOME_RECT], look, clipSeconds: 8 });
    expect(out.perLine).toEqual([{ dy: 0, off: false }]);
    expect(out).toMatchObject({ shots: 1, moved: 0, off: 0 });
  });
  it("moves only on a cut: every line of a shot moves by the same amount, and another shot stays", () => {
    const look = { cuts: [4], frames: [{ t: 0.5, found: [] }, { t: 5, found: [LOW_FACE] }, { t: 6.5, found: [] }] };
    const lines = [line(0.2, 1.5), line(4.5, 5.5, 3), line(5.6, 7, 6)];
    const out = placeLines({ lines, rects: [HOME_RECT, HOME_RECT, HOME_RECT], look, clipSeconds: 8 });
    expect(out.perLine).toEqual([{ dy: 0, off: false }, { dy: -220, off: false }, { dy: -220, off: false }]);
    expect(out).toMatchObject({ shots: 2, moved: 1, off: 0 });
  });
  it("leaves a shot's captions off when a face covers the whole band", () => {
    // A face the height of the band: wherever an 800 x 160 line goes it covers an eighth of it.
    const tall = box("face", 290, 220, 500, 1280);
    const wide = { x: 140, y: 1340, w: 800, h: 160 };
    const look = { cuts: [4], frames: [{ t: 0.5, found: [tall] }, { t: 1, found: [tall] }, { t: 5, found: [] }] };
    const out = placeLines({ lines: [line(0.2, 0.8), line(0.9, 1.6, 3), line(4.5, 5.5, 6)], rects: [wide, wide, wide], look, clipSeconds: 8 });
    expect(out.perLine).toEqual([{ dy: 0, off: true }, { dy: 0, off: true }, { dy: 0, off: false }]);
    expect(out).toMatchObject({ shots: 2, moved: 0, off: 1 });
  });
  it("leaves a shot's captions off when they would cover a quarter of the label wherever they go", () => {
    const label = box("label", 290, 220, 500, 1280);
    const big = { x: 140, y: 1180, w: 800, h: 320 };
    const out = placeLines({ lines: [line(0.2, 1.5)], rects: [big], look: { cuts: [], frames: [{ t: 0.5, found: [label] }] }, clipSeconds: 8 });
    expect(out.perLine).toEqual([{ dy: 0, off: true }]);
    // Under a quarter of the label: it is let through, and nothing is said.
    const small = { x: 140, y: 1340, w: 800, h: 160 };
    expect(placeLines({ lines: [line(0.2, 1.5)], rects: [small], look: { cuts: [], frames: [{ t: 0.5, found: [label] }] }, clipSeconds: 8 }).off).toBe(0);
  });
  it("a clip with no cut found is one shot, placed once, however many lines it has", () => {
    const frames = Array.from({ length: 16 }, (_, i) => ({ t: i / 2, found: i === 5 ? [LOW_FACE] : [] }));
    const lines = Array.from({ length: 6 }, (_, i) => line(i * 1.2 + 0.1, i * 1.2 + 1.1, i * 3));
    const out = placeLines({ lines, rects: lines.map(() => HOME_RECT), look: { cuts: [], frames }, clipSeconds: 8 });
    expect(new Set(out.perLine.map((p) => p.dy)).size).toBe(1);
    expect(out.perLine[0].dy).toBeLessThan(0);
    expect(out).toMatchObject({ shots: 1, moved: 1, off: 0 });
  });
  it("cuts that match nothing (past the clip's end, more than the lines) place no shot twice and count only shots with a line", () => {
    const out = placeLines({ lines: [line(0.2, 1.5)], rects: [HOME_RECT], look: { cuts: [3, 5, 7, 40], frames: [{ t: 0.5, found: [] }] }, clipSeconds: 8 });
    expect(out).toEqual({ perLine: [{ dy: 0, off: false }], shots: 1, moved: 0, off: 0 });
  });
  it("a face counts most: with the product at home and a face above it, the line stays on the product", () => {
    const look = { cuts: [], frames: [{ t: 0.5, found: [box("face", 240, 220, 600, 1160), box("product", 240, 1380, 600, 140)] }] };
    const out = placeLines({ lines: [line(0.2, 1.5)], rects: [HOME_RECT], look, clipSeconds: 8 });
    expect(out.perLine[0].off).toBe(false);
    // Still on the product (its top is at 1380), not up on the face.
    expect(HOME_RECT.y + HOME_RECT.h + out.perLine[0].dy).toBeGreaterThan(1380 + 60);
  });
  it("a line with no frame while it is up is placed by the nearest frame of its shot", () => {
    const out = placeLines({ lines: [line(0.6, 0.9)], rects: [HOME_RECT], look: { cuts: [], frames: [{ t: 0.5, found: [LOW_FACE] }, { t: 1, found: [] }] }, clipSeconds: 8 });
    expect(out.perLine).toEqual([{ dy: -220, off: false }]);
  });
  it("a Slam word mid-frame may move down as well as up, to the nearer clear place", () => {
    const mid = { x: 300, y: 900, w: 480, h: 172 };
    const face = box("face", 300, 700, 480, 300);
    const out = placeLines({ lines: [line(0.2, 1.5)], rects: [mid], look: { cuts: [], frames: [{ t: 0.5, found: [face] }] }, clipSeconds: 8 });
    // Down by 100 clears the face's bottom edge at 1000; up would take 380.
    expect(out.perLine).toEqual([{ dy: 100, off: false }]);
  });
  it("an empty look moves nothing and leaves nothing off", () => {
    const lines = [line(0.2, 1.5), line(4.5, 5.5, 3)];
    expect(placeLines({ lines, rects: [HOME_RECT, HOME_RECT], look: { cuts: [], frames: [] }, clipSeconds: 8 }))
      .toEqual({ perLine: [{ dy: 0, off: false }, { dy: 0, off: false }], shots: 1, moved: 0, off: 0 });
    expect(placeLines({ lines: [], rects: [], look: { cuts: [2], frames: [{ t: 0, found: [LOW_FACE] }] }, clipSeconds: 8 })).toEqual({ perLine: [], shots: 0, moved: 0, off: 0 });
  });
});

describe("keeping captions off the end card's pill", () => {
  const PILL_UP = [{ from: 17, to: 20, ...PILL }];
  /** A line with its top at 500, on a face from 450 to 800: up is the nearer clear place, and up is where the pill is. */
  const RECT = { x: 263, y: 500, w: 554, h: 119 };
  const look = (t: number) => ({ cuts: [], frames: [{ t, found: [box("face", 240, 450, 600, 350)] }] });

  it("moves a line elsewhere when a face would send it up onto the pill", () => {
    const args = { lines: [line(17.5, 19)], rects: [RECT], look: look(18), clipSeconds: 20 };
    // Up to 320 is over the pill; down to 800 is clear of the face and the pill.
    expect(placeLines(args).perLine).toEqual([{ dy: -180, off: false }]);
    expect(placeLines({ ...args, own: PILL_UP }).perLine).toEqual([{ dy: 300, off: false }]);
  });
  it("is not felt by a line that ends before the pill is up", () => {
    const args = { lines: [line(15, 16.9)], rects: [RECT], look: look(16), clipSeconds: 20 };
    expect(placeLines({ ...args, own: PILL_UP })).toEqual(placeLines(args));
    expect(placeLines({ ...args, own: PILL_UP }).perLine).toEqual([{ dy: -180, off: false }]);
  });
  it("leaves the shot's captions off when a tenth of an own box is covered wherever they go", () => {
    const wide = { x: 140, y: 1340, w: 800, h: 160 };
    const own = [{ from: 17, to: 20, x: 290, y: 220, w: 500, h: 1280 }];
    const out = placeLines({ lines: [line(15, 16), line(17.5, 19, 3)], rects: [wide, wide], look: { cuts: [], frames: [] }, clipSeconds: 20, own });
    expect(out.perLine).toEqual([{ dy: 0, off: true }, { dy: 0, off: true }]);
    expect(out).toMatchObject({ shots: 1, moved: 0, off: 1 });
  });
  it("is not felt by a line that ends exactly when the pill comes up", () => {
    const args = { lines: [line(15, 17)], rects: [RECT], look: look(16), clipSeconds: 20 };
    expect(placeLines({ ...args, own: PILL_UP })).toEqual(placeLines(args));
  });
  it("leaves the captions off when any part of an own box is covered wherever they go, however little", () => {
    // Twenty pixels wide down the whole safe area, beside 1260 of its own width that no line reaches.
    const own = [{ from: 17, to: 20, x: 797, y: 0, w: 2000, h: 1920 }];
    const out = placeLines({ lines: [line(17.5, 19)], rects: [HOME_RECT], look: { cuts: [], frames: [] }, clipSeconds: 20, own });
    expect(out.perLine).toEqual([{ dy: 0, off: true }]);
  });
  it("a clear place a step further on wins over one that touches an own box by a hair", () => {
    // At -100 the line's bottom edge (1412) is 0.2 over the box; at -120 it is clear.
    const own = [{ from: 17, to: 20, x: 263, y: 1411.8, w: 554, h: 300 }];
    const out = placeLines({ lines: [line(17.5, 19)], rects: [HOME_RECT], look: { cuts: [], frames: [] }, clipSeconds: 20, own });
    expect(out.perLine).toEqual([{ dy: -120, off: false }]);
  });
  it("counts in a shot where nothing was looked at", () => {
    const own = [{ from: 17, to: 20, ...HOME_RECT }];
    const out = placeLines({ lines: [line(17.5, 19)], rects: [HOME_RECT], look: { cuts: [], frames: [] }, clipSeconds: 20, own });
    expect(out.perLine[0].off).toBe(false);
    expect(out.perLine[0].dy).toBeLessThan(0);
    expect(out).toMatchObject({ shots: 1, moved: 1, off: 0 });
  });
});
