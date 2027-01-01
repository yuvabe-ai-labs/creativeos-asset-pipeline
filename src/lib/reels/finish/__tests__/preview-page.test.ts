import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { previewInputs } from "../../../../../public/reel-finish/preview.mjs";

// The finish page as the board's preview (D734): it takes its inputs from the page that frames it,
// and from nobody else.
const OWN = "https://app.example";
const message = { type: "reel-finish", clipUrl: "https://files/clip.mp4", words: [{ text: "Hi", start: 0, end: 0.3 }], ranked: [0], style: "slam" };

describe("what the preview accepts from the page that frames it", () => {
  it("takes a message from its own origin", () => {
    expect(previewInputs(message, OWN, OWN)).toEqual({ clipUrl: "https://files/clip.mp4", words: [{ text: "Hi", start: 0, end: 0.3 }], ranked: [0], style: "slam", look: null, transitions: null, allowed: [] });
  });
  it("ignores a message from another origin", () => expect(previewInputs(message, "https://evil.example", OWN)).toBeNull());
  it("ignores a message that is not for it", () => {
    expect(previewInputs({ ...message, type: "something-else" }, OWN, OWN)).toBeNull();
    expect(previewInputs("reel-finish", OWN, OWN)).toBeNull();
    expect(previewInputs(null, OWN, OWN)).toBeNull();
  });
  it("ignores a message with no clip", () => expect(previewInputs({ ...message, clipUrl: "" }, OWN, OWN)).toBeNull());
  it("reads the rest loosely: words of the wrong shape are dropped, a missing ranking is none", () => {
    expect(previewInputs({ type: "reel-finish", clipUrl: "https://files/clip.mp4", words: [{ text: "Hi", start: 0, end: 0.3 }, { text: 3 }, null], style: "none" }, OWN, OWN))
      .toEqual({ clipUrl: "https://files/clip.mp4", words: [{ text: "Hi", start: 0, end: 0.3 }], ranked: [], style: "none", look: null, transitions: null, allowed: [] });
  });
  it("takes the clip's kept transitions, cleaned: a kind that is not one of the five never reaches the drawing (D739)", () => {
    const kept = { cuts: [2, 4], shots: 3, ranked: [["flash", "spin"], ["dip"]], order: [1, 0] };
    expect(previewInputs({ ...message, transitions: kept }, OWN, OWN)?.transitions).toEqual({ cuts: [2, 4], shots: 3, ranked: [["flash"], ["dip"]], order: [1, 0] });
    expect(previewInputs({ ...message, transitions: { cuts: [2], shots: 2, ranked: [["flash"]], order: [0] } }, OWN, OWN)?.transitions)
      .toEqual({ cuts: [2], shots: 2, ranked: [["flash"]], order: [0] });
  });
  it("a message with no transitions has none, and every cut is plain", () => {
    expect(previewInputs(message, OWN, OWN)?.transitions).toBeNull();
    expect(previewInputs({ ...message, transitions: null }, OWN, OWN)?.transitions).toBeNull();
    expect(previewInputs({ ...message, transitions: "x" }, OWN, OWN)?.transitions).toBeNull();
  });
  it("takes the tiles that are on; anything but a list of names is none", () => {
    expect(previewInputs({ ...message, allowed: ["flash", "dip"] }, OWN, OWN)?.allowed).toEqual(["flash", "dip"]);
    expect(previewInputs({ ...message, allowed: ["flash", 3, null] }, OWN, OWN)?.allowed).toEqual(["flash"]);
    expect(previewInputs(message, OWN, OWN)?.allowed).toEqual([]);
    expect(previewInputs({ ...message, allowed: "flash" }, OWN, OWN)?.allowed).toEqual([]);
  });
  it("takes what was found in the clip, cleaned: a box it cannot use never reaches the drawing (D738)", () => {
    const face = { kind: "face", x: 300, y: 1300, w: 480, h: 300 };
    const look = { cuts: [2.5, "x"], frames: [{ t: 0, found: [face, { kind: "hand", x: 0, y: 0, w: 9, h: 9 }, { kind: "face", x: 0, y: 0, w: 0, h: 9 }] }] };
    expect(previewInputs({ ...message, look }, OWN, OWN)?.look).toEqual({ cuts: [2.5], frames: [{ t: 0, found: [face] }] });
    // Looked at, nothing found: still a look.
    expect(previewInputs({ ...message, look: {} }, OWN, OWN)?.look).toEqual({ cuts: [], frames: [] });
  });
  it("a message with no look, for a reel finished before clips were looked at, has none: captions at home", () => {
    expect(previewInputs(message, OWN, OWN)?.look).toBeNull();
    expect(previewInputs({ ...message, look: null }, OWN, OWN)?.look).toBeNull();
    expect(previewInputs({ ...message, look: "x" }, OWN, OWN)?.look).toBeNull();
  });
});

describe("the page, set up to be its own preview", () => {
  const root = process.cwd();
  const template = readFileSync(path.join(root, "public/reel-finish/index.template.html"), "utf8");
  const page = readFileSync(path.join(root, "public/reel-finish/page.mjs"), "utf8");
  it("each face has a second source the app serves, for when the worker's font files are not beside it", () => {
    expect(template).toMatch(/font-family: "Gilroy"; src: url\("assets\/fonts\/Gilroy-SemiBold\.ttf"\) format\("truetype"\), url\("\/reel-finish\/font"\) format\("truetype"\)/);
    expect(template).toMatch(/font-family: "Clash Display"; src: url\("assets\/fonts\/ClashDisplaySemibold\.woff2"\) format\("woff2"\), url\("\/reel-finish\/font\?family=clash"\) format\("woff2"\)/);
  });
  it("places the captions with the worker's own functions, and measures nothing drawn to do it (D738)", () => {
    expect(page).toContain('import { cleanLook, lineRect, placeLines } from "./place.mjs"');
    expect(page.match(/placeLines\(/g)).toHaveLength(1);
    expect(page.match(/lineRect\(/g)).toHaveLength(1);
    // The preview hands its look to the same draw().
    const preview = readFileSync(path.join(root, "public/reel-finish/preview.mjs"), "utf8");
    expect(preview).toContain("look: inputs.look");
  });
  it("draws through one code path: the preview only supplies inputs to the same draw()", () => {
    expect(page).toContain('import { startPreview } from "./preview.mjs"');
    expect(page.match(/buildLines\(/g)).toHaveLength(1);
  });
  it("declares the transitions as its fifth variable (D739)", () => {
    expect(template).toContain(`{"id":"transitions","type":"string","label":"The clip's cuts and the transition on each, as JSON: {cuts,perCut}","default":"null"}`);
  });
  it("has the three effect layers between the clip and the captions, and draws the captions over every one", () => {
    const at = (id: string) => template.indexOf(`<div id="${id}"`);
    const track = (id: string) => Number(template.match(new RegExp(`<div id="${id}"[^>]*data-track-index="(\\d+)"`))?.[1]);
    for (const [id, n] of [["fx-flash", 1], ["fx-dip", 2], ["fx-leak", 3]] as const) {
      expect(at(id)).toBeGreaterThan(template.indexOf('<video id="footage"'));
      expect(at(id)).toBeLessThan(at("caps-layer"));
      expect(template).toMatch(new RegExp(`<div id="${id}" class="clip fx" data-start="0" data-duration="__SECONDS__" data-track-index="${n}"`));
    }
    const all = [...template.matchAll(/data-track-index="(\d+)"/g)].map((m) => Number(m[1]));
    expect(track("caps-layer")).toBe(4);
    expect(Math.max(...all)).toBe(track("caps-layer"));
    expect(template).toMatch(/\.fx \{[^}]*opacity: 0;[^}]*pointer-events: none;/);
    expect(template).toMatch(/<filter id="hblur"[^>]*><feGaussianBlur /);
  });
  it("the preview picks the transitions with the words it is handed, as the run does, and draws them with the same draw()", () => {
    const preview = readFileSync(path.join(root, "public/reel-finish/preview.mjs"), "utf8");
    expect(preview).toContain("pickTransitions({ kept: inputs.transitions, allowed: inputs.allowed, words })");
    expect(page).toContain("effectSpans(");
    // Every effect uses the page's own easing: no GSAP names, no springs.
    expect(page).not.toMatch(/ease: "/);
  });
  it("the app's build carries the two font files the font route reads", () => {
    const config = readFileSync(path.join(root, "next.config.ts"), "utf8");
    expect(config).toContain('"/reel-finish/font"');
    expect(config).toContain("./src/fonts/gilroy/Gilroy-SemiBold.ttf");
    expect(config).toContain("./src/fonts/clash-display/ClashDisplaySemibold.woff2");
  });
});
