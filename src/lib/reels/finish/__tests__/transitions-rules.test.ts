import { describe, expect, it } from "vitest";
import { KINDS, LIMITS, TIMING, cleanTransitions, effectSpans, midSentence, pickTransitions } from "../../../../../public/reel-finish/transitions.mjs";

// Which cut gets which transition. The numbers are written out.

const w = (text: string, start: number) => ({ text, start });
const ALL = [...KINDS];
const kept = (cuts: number[], shots: number, ranked: string[][] | null, order: number[]) => ({ cuts, shots, ranked, order }) as never;

describe("cleaning what a model answered", () => {
  it("is null unless an object with a list of cuts", () => {
    for (const v of [null, "x", [], {}]) expect(cleanTransitions(v)).toBeNull();
  });
  it("keeps cuts that are finite, above 0 and ascending", () =>
    expect(cleanTransitions({ cuts: [4.2, NaN, -1, 2, 9.8], shots: 4, ranked: null, order: [] })?.cuts).toEqual([4.2, 9.8]));
  it("keeps at most 40 cuts", () =>
    expect(cleanTransitions({ cuts: Array.from({ length: 50 }, (_, i) => i + 1) })?.cuts).toHaveLength(LIMITS.maxCuts));
  it("shots is a whole number of 0 or more, else 0", () => {
    expect(cleanTransitions({ cuts: [1], shots: 3 })?.shots).toBe(3);
    for (const shots of [-1, 2.5, "x", undefined]) expect(cleanTransitions({ cuts: [1], shots })?.shots).toBe(0);
  });
  it("one list per cut: a missing one is empty", () =>
    expect(cleanTransitions({ cuts: [1, 2], shots: 3, ranked: [["dip"]], order: [0, 1] })?.ranked).toEqual([["dip"], []]));
  it("extra lists are dropped", () =>
    expect(cleanTransitions({ cuts: [1], shots: 2, ranked: [["dip"], ["flash"]], order: [0] })?.ranked).toEqual([["dip"]]));
  it("a ranking keeps only known kinds, each once", () =>
    expect(cleanTransitions({ cuts: [1], shots: 2, ranked: [["dip", "dip", "wipe", "flash"]], order: [0] })?.ranked).toEqual([["dip", "flash"]]));
  it("ranked that is not a list is null", () => expect(cleanTransitions({ cuts: [1], shots: 2, ranked: "x", order: [] })?.ranked).toBeNull());
  it("order [1, 1, 7] for three cuts is [1, 0, 2]", () =>
    expect(cleanTransitions({ cuts: [1, 2, 3], shots: 4, ranked: null, order: [1, 1, 7] })?.order).toEqual([1, 0, 2]));
  it("no order is clip order", () => expect(cleanTransitions({ cuts: [1, 2], shots: 3 })?.order).toEqual([0, 1]));
});

describe("midSentence", () => {
  it("is false when the next word starts within 0.25 s before the cut", () =>
    expect(midSentence(4.2, [w("again.", 3.0), w("So", 4.1)])).toBe(false));
  it("is true when the next word starts earlier than that", () =>
    expect(midSentence(4.2, [w("again.", 3.0), w("So", 3.5)])).toBe(true));
  it("is false when the sentence end is the last word", () => expect(midSentence(4.2, [w("again.", 3.0)])).toBe(false));
  it("is true before any sentence end", () => expect(midSentence(1, [w("so", 0.2), w("then", 0.6), w("end.", 2)])).toBe(true));
  it("is false with no words", () => expect(midSentence(1, [])).toBe(false));
  it("counts ! and ?", () => {
    expect(midSentence(4.2, [w("what?", 3.0), w("So", 4.1)])).toBe(false);
    expect(midSentence(4.2, [w("go!", 3.0), w("So", 4.1)])).toBe(false);
  });
});

describe("picking transitions", () => {
  const pick = (k: ReturnType<typeof kept> | null, allowed: string[] = ALL, words: Array<{ text: string; start: number }> = []) =>
    pickTransitions({ kept: k, allowed, words });

  it("takes the most important cuts first, at most half rounded up", () => {
    const r = pick(kept([1, 2, 3, 4], 5, [["dip", "flash"], ["flash"], ["leak"], ["dip"]], [3, 1, 0, 2]));
    expect(r).toEqual({ perCut: [null, "flash", null, "dip"], used: 2, why: "ok" });
  });
  it("never the same kind on neighbouring cuts (limit 1 of 2)", () =>
    expect(pick(kept([1, 2], 3, [["dip"], ["dip", "zoom"]], [0, 1])).perCut).toEqual(["dip", null]));
  it("a later neighbour is moved to its next kind", () =>
    expect(pick(kept([1, 2, 3], 4, [["dip"], ["dip", "zoom"], ["dip"]], [0, 1, 2])).perCut).toEqual(["dip", "zoom", null]));
  it("a neighbour picked earlier counts on either side", () =>
    expect(pick(kept([1, 2, 3], 4, [["dip", "flash"], ["dip"], []], [1, 0, 2])).perCut).toEqual(["flash", "dip", null]));
  it("mid-sentence most important cut is plain and the next takes its place", () => {
    const words = [w("a", 0.1), w("b", 0.5), w("c.", 0.9), w("Go", 2.0)];
    // cut 0 at 0.7 is mid-sentence; cut 1 at 2.0 is clean.
    const r = pick(kept([0.7, 2.0], 3, [["flash"], ["dip"]], [0, 1]), ALL, words);
    expect(r.perCut).toEqual([null, "dip"]);
    expect(r.used).toBe(1);
  });
  it("rounds up: three cuts allow two, one cut allows one", () => {
    expect(pick(kept([1, 2, 3], 4, [["flash"], ["dip"], ["zoom"]], [0, 1, 2])).used).toBe(2);
    expect(pick(kept([1], 2, [["flash"]], [0])).used).toBe(1);
  });
  it("passes over a kind that is not allowed", () =>
    expect(pick(kept([1], 2, [["flash", "dip"]], [0]), ["dip"]).perCut).toEqual(["dip"]));
  it("nothing allowed in a ranking is plain", () => {
    const r = pick(kept([1], 2, [["flash"]], [0]), ["dip"]);
    expect(r.perCut).toEqual([null]);
    expect(r.used).toBe(0);
    expect(r.why).toBe("ok");
  });
  it("shots 5 with three cuts still gets transitions (D740)", () =>
    expect(pick(kept([1, 2, 3], 5, [["flash"], ["dip"], ["zoom"]], [0, 1, 2]))).toEqual({ perCut: ["flash", "dip", null], used: 2, why: "ok" }));
  it("extra cuts that all list every kind never repeat a kind on neighbours", () => {
    const EVERY = ["flash", "leak", "zoom", "whip", "dip"];
    const got = pick(kept([1, 2, 3, 4, 5, 6], 1, [EVERY, EVERY, EVERY, EVERY, EVERY, EVERY], [0, 1, 2, 3, 4, 5]));
    expect(got.used).toBe(3);
    got.perCut.forEach((k: string | null, i: number) => { if (k && got.perCut[i + 1]) expect(k).not.toBe(got.perCut[i + 1]); });
  });
  it("ranked null is not-ranked", () =>
    expect(pick(kept([1, 2], 3, null, [0, 1]))).toEqual({ perCut: [null, null], used: 0, why: "not-ranked" }));
  it("no allowed kind is none-allowed", () => {
    expect(pick(kept([1, 2], 3, [["flash"], ["dip"]], [0, 1]), [])).toEqual({ perCut: [null, null], used: 0, why: "none-allowed" });
    expect(pick(kept([1], 2, [["flash"]], [0]), ["wipe"]).why).toBe("none-allowed");
  });
  it("kept null, or no cuts, is no-cuts with no answers", () => {
    expect(pick(null)).toEqual({ perCut: [], used: 0, why: "no-cuts" });
    expect(pick(kept([], 1, [], []))).toEqual({ perCut: [], used: 0, why: "no-cuts" });
  });
});

describe("effect spans", () => {
  it("a flash on a cut at 0.05 starts at 0", () => {
    const [s] = effectSpans(["flash"], [0.05], 10);
    expect(s).toEqual({ kind: "flash", index: 0, cut: 0.05, from: 0, to: 0.05 + TIMING.flash.out });
  });
  it("a dip on a cut 0.1 s before the end stops at the clip's end", () => {
    const [s] = effectSpans(["dip"], [9.9], 10);
    expect(s.from).toBeCloseTo(9.7, 10);
    expect(s.to).toBe(10);
  });
  it("one per cut with a transition; a cut at or past the end gives none", () => {
    const spans = effectSpans(["zoom", null, "leak", "dip"], [2, 4, 6, 10], 10);
    expect(spans.map((s) => s.index)).toEqual([0, 2]);
    expect(spans[0]).toEqual({ kind: "zoom", index: 0, cut: 2, from: 1.75, to: 2.45 });
  });
  it("whip's picture covers its slide", () => expect(TIMING.whip.scale).toBeGreaterThanOrEqual(1 + (2 * TIMING.whip.shift) / 100));
});
