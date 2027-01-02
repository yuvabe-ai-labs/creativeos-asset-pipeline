import { describe, expect, it } from "vitest";
import { lastFailedWithSheet, sheetGrid, sheetPixels, sheetPlan } from "../sheet-plan";

const urls = (n: number) => Array.from({ length: n }, (_, i) => `https://x/sketch-${i + 1}.png`);
const ready = (n: number) => urls(n).map((url) => ({ sketch: { status: "ready", url } }));

describe("sheetGrid", () => {
  it.each([[1,1,1],[2,2,1],[4,2,2],[5,3,2],[9,3,3],[10,4,3],[12,4,3],[15,4,4]])("%i shots: %i across, %i down", (n, across, down) => {
    expect(sheetGrid(n)).toEqual({ panels: n, across, down });
  });
});

describe("sheetPixels", () => {
  it("the sheet is the clip's own size", () => {
    expect(sheetPixels("480p")).toEqual({ width: 480, height: 854 });
    expect(sheetPixels("720p")).toEqual({ width: 720, height: 1280 });
    expect(sheetPixels("1080p")).toEqual({ width: 1080, height: 1920 });
    expect(sheetPixels(undefined)).toEqual({ width: 720, height: 1280 });
  });
});

describe("sheetPlan", () => {
  it("goes when every shot has a ready sketch, in shot order", () => {
    expect(sheetPlan({ shots: ready(9), shape: "9:16", room: 1 })).toEqual({ ok: true, urls: urls(9), grid: { panels: 9, across: 3, down: 3 } });
  });

  it("15 shots still go", () => {
    expect(sheetPlan({ shots: ready(15), shape: "9:16", room: 1 })).toMatchObject({ ok: true, grid: { panels: 15 } });
  });

  it.each([["drawing"], ["failed"], ["none"]])("a %s sketch: no sheet, a sketch is missing", (status) => {
    expect(sheetPlan({ shots: [...ready(2), { sketch: { status, url: null } }], shape: "9:16", room: 1 })).toEqual({ ok: false, miss: "missing" });
  });

  // A sketch being redrawn can still hold its old address: it is not the shot's sketch any more.
  it("a sketch that is not ready is missing even with an address", () => {
    const shots = [...ready(2), { sketch: { status: "drawing", url: "https://x/old.png" } }];
    expect(sheetPlan({ shots, shape: "9:16", room: 1 })).toEqual({ ok: false, miss: "missing" });
  });

  it("a ready sketch with no address counts as missing", () => {
    const shots = [...ready(2), { sketch: { status: "ready", url: null } }];
    expect(sheetPlan({ shots, shape: "9:16", room: 1 })).toEqual({ ok: false, miss: "missing" });
  });

  it("a wide clip gets no sheet", () => {
    expect(sheetPlan({ shots: ready(3), shape: "16:9", room: 1 })).toEqual({ ok: false, miss: "wide" });
  });

  it("more than 15 shots: no sheet", () => {
    expect(sheetPlan({ shots: ready(16), shape: "9:16", room: 1 })).toEqual({ ok: false, miss: "tooMany" });
  });

  it("no room for one more picture: no sheet", () => {
    expect(sheetPlan({ shots: ready(3), shape: "9:16", room: 0 })).toEqual({ ok: false, miss: "noRoom" });
  });

  it("no shots: no sheet, missing", () => {
    expect(sheetPlan({ shots: [], shape: "9:16", room: 1 })).toEqual({ ok: false, miss: "missing" });
  });

  // When several hold, the one said is the first of: wide, too many, missing, no room.
  it("says the first reason that holds", () => {
    const unready = [{ sketch: { status: "none", url: null } }];
    const many = [...ready(15), ...unready];
    expect(sheetPlan({ shots: many, shape: "16:9", room: 0 })).toEqual({ ok: false, miss: "wide" });
    expect(sheetPlan({ shots: many, shape: "9:16", room: 0 })).toEqual({ ok: false, miss: "tooMany" });
    expect(sheetPlan({ shots: unready, shape: "9:16", room: 0 })).toEqual({ ok: false, miss: "missing" });
  });
});

describe("lastFailedWithSheet (D749)", () => {
  const ready = { status: "ready", sent: { sheetAt: 0 } };
  it("is true only when the newest clip failed and had the sheet", () => {
    expect(lastFailedWithSheet([ready, { status: "failed", sent: { sheetAt: 0 } }])).toBe(true);
    expect(lastFailedWithSheet([{ status: "failed", sent: { sheetAt: 0 } }, ready])).toBe(false);
    expect(lastFailedWithSheet([{ status: "failed", sent: { sheetAt: null } }])).toBe(false);
    expect(lastFailedWithSheet([{ status: "failed", sent: null }])).toBe(false);
    expect(lastFailedWithSheet([{ status: "making", sent: { sheetAt: 0 } }])).toBe(false);
    expect(lastFailedWithSheet([])).toBe(false);
  });
});
