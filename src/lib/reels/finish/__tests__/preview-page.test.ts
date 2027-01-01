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
    expect(previewInputs(message, OWN, OWN)).toEqual({ clipUrl: "https://files/clip.mp4", words: [{ text: "Hi", start: 0, end: 0.3 }], ranked: [0], style: "slam", look: null });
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
      .toEqual({ clipUrl: "https://files/clip.mp4", words: [{ text: "Hi", start: 0, end: 0.3 }], ranked: [], style: "none", look: null });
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
  it("the app's build carries the two font files the font route reads", () => {
    const config = readFileSync(path.join(root, "next.config.ts"), "utf8");
    expect(config).toContain('"/reel-finish/font"');
    expect(config).toContain("./src/fonts/gilroy/Gilroy-SemiBold.ttf");
    expect(config).toContain("./src/fonts/clash-display/ClashDisplaySemibold.woff2");
  });
});
