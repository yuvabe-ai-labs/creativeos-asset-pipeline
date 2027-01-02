import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PILL } from "../../../../../public/reel-finish/end.mjs";
import { previewInputs, startPreview } from "../../../../../public/reel-finish/preview.mjs";

// The finish page as the board's preview (D734): it takes its inputs from the page that frames it,
// and from nobody else.
const OWN = "https://app.example";
const message = { type: "reel-finish", clipUrl: "https://files/clip.mp4", words: [{ text: "Hi", start: 0, end: 0.3 }], ranked: [0], style: "slam" };

describe("what the preview accepts from the page that frames it", () => {
  it("takes a message from its own origin", () => {
    expect(previewInputs(message, OWN, OWN)).toEqual({ clipUrl: "https://files/clip.mp4", words: [{ text: "Hi", start: 0, end: 0.3 }], ranked: [0], style: "slam", look: null, transitions: null, allowed: [], end: null });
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
      .toEqual({ clipUrl: "https://files/clip.mp4", words: [{ text: "Hi", start: 0, end: 0.3 }], ranked: [], style: "none", look: null, transitions: null, allowed: [], end: null });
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

describe("the end card the preview accepts (D740)", () => {
  const end = { kind: "card", words: { line: "Glow starts tonight", button: "Shop on Purplle", where: "purplle.com" }, mark: "logo", brandName: "DermDoc", logo: "/api/clients/c1/logo" };
  const taken = (over: object) => previewInputs({ ...message, end: { ...end, ...over } }, OWN, OWN)?.end;
  it("keeps a good one, its words tidied as the worker tidies them", () => {
    expect(taken({})).toEqual(end);
    expect(taken({ kind: "over" })?.kind).toBe("over");
    expect(taken({ words: { line: "  Glow \n tonight ", button: "Shop" } })?.words).toEqual({ line: "Glow tonight", button: "Shop", where: "" });
  });
  it("a look it does not draw is no end card", () => {
    for (const kind of ["none", "spin", 3, undefined]) expect(taken({ kind })).toBeNull();
  });
  it("words over a limit, or none at all, are no end card", () => {
    expect(taken({ words: { line: "x".repeat(41), button: "Shop", where: "" } })).toBeNull();
    expect(taken({ words: null })).toBeNull();
  });
  it("refuses a logo on another origin, also one written to look like a path", () => {
    for (const logo of ["https://evil.example/logo.png", "//evil.example/logo.png", "/\\evil.example/logo.png", "logo.png", 3, ""]) expect(taken({ logo })?.logo).toBeNull();
  });
  it("anything but the two marks is the name, and a brand name that is not text is empty", () => {
    expect(taken({ mark: "name" })?.mark).toBe("name");
    expect(taken({ mark: "x" })?.mark).toBe("name");
    expect(taken({ brandName: 3 })?.brandName).toBe("");
  });
  it("a message without one has none", () => {
    for (const none of [undefined, null, "x", []]) expect(previewInputs({ ...message, end: none }, OWN, OWN)?.end).toBeNull();
  });
});

describe("the preview plays the end card after the clip (D740)", () => {
  afterEach(() => vi.unstubAllGlobals());
  /** A page with a clip of 10 s, its listeners and its animation frames in the test's hands. */
  function open(kind: string) {
    const heard: Record<string, (event?: unknown) => void> = {};
    let frame: (now: number) => void = () => {};
    const listen = (type: string, fn: (event?: unknown) => void) => { heard[type] = fn; };
    const footage = { duration: 10, currentTime: 0, src: "", controls: false, addEventListener: listen, removeAttribute: () => {} };
    vi.stubGlobal("document", { documentElement: { classList: { add: () => {} }, style: { setProperty: () => {} } } });
    vi.stubGlobal("window", { innerWidth: 270, location: { origin: OWN }, addEventListener: listen, requestAnimationFrame: (fn: (now: number) => void) => { frame = fn; } });
    let time = -1;
    const draw = vi.fn(() => ({ time: (t: number) => { time = t; } }));
    startPreview({ footage, draw });
    const send = (k: string) => heard.message({ origin: OWN, data: { ...message, end: { kind: k, words: { line: "Glow", button: "Shop", where: "" }, mark: "name", brandName: "DermDoc", logo: null } } });
    send(kind);
    heard.loadedmetadata();
    return { footage, draw, send, fire: (type: string) => heard[type](), at: (ms: number) => { frame(ms); return time; }, time: () => time };
  }
  /** The clip played to its end. */
  const ended = (kind: string) => {
    const page = open(kind);
    page.footage.currentTime = 10;
    page.fire("ended");
    return page;
  };
  it.each(["card", "full"])("%s: the page's clock runs on past the clip, and holds 2.6 s after it", (kind) => {
    const page = ended(kind);
    expect(page.at(5000)).toBe(10);
    expect(page.at(6000)).toBeCloseTo(11);
    expect(page.at(7600)).toBeCloseTo(12.6);
    expect(page.at(60_000)).toBeCloseTo(12.6);
  });
  it.each(["seeking", "play"])("%s puts the clock back on the clip's", (type) => {
    const page = ended("card");
    page.at(5000);
    page.at(6000);
    page.footage.currentTime = 4;
    page.fire(type);
    expect(page.at(6100)).toBe(4);
    expect(page.at(9000)).toBe(4);
  });
  it("the end card plays from its start each time the clip ends", () => {
    const page = ended("card");
    page.at(5000);
    page.at(9000);
    page.fire("seeking");
    page.fire("ended");
    expect(page.at(20_000)).toBe(10);
    expect(page.at(21_000)).toBeCloseTo(11);
  });
  it("over adds no time: the clock never passes the clip's length", () => {
    const page = ended("over");
    page.at(5000);
    expect(page.at(9000)).toBe(10);
  });
  it("words typed while the end card is held are drawn in place, still held", () => {
    const page = ended("card");
    page.at(5000);
    page.at(9000);
    page.send("card");
    expect(page.time()).toBeCloseTo(12.6);
    expect(page.draw).toHaveBeenLastCalledWith(expect.objectContaining({ end: expect.objectContaining({ kind: "card", brandName: "DermDoc" }) }));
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
    expect(track("caps-layer")).toBe(4);
    expect(template).toMatch(/\.fx \{[^}]*opacity: 0;[^}]*pointer-events: none;/);
    expect(template).toMatch(/<filter id="hblur"[^>]*><feGaussianBlur /);
  });
  it("has the end card above the captions, on its own time, in a page as long as the finished reel (D740)", () => {
    expect(template).toMatch(/<section id="end" class="clip"[^>]* data-start="__END_START__" data-duration="__END_SECONDS__" data-track-index="5"/);
    expect(template.indexOf('<section id="end"')).toBeGreaterThan(template.indexOf('<div id="caps-layer"'));
    expect(template).toMatch(/<div id="root"[^>]* data-duration="__TOTAL__"/);
    expect(template).toMatch(/<video id="footage"[^>]* data-duration="__SECONDS__"/);
    expect(template).toMatch(/<div id="caps-layer"[^>]* data-duration="__SECONDS__"/);
    // Hidden until a look is drawn.
    expect(template).toContain('data-look="none"');
    expect(template).toContain('#end[data-look="none"] { display: none; }');
  });
  it("the pill is drawn inside the place the captions stay off, and the page hands that place on as the run does", () => {
    const pill = template.match(/#end\[data-look="over"\] #end-card \{([^}]*)\}/)?.[1];
    expect(pill).toContain(`max-width: ${PILL.w}px;`);
    expect(pill).toContain(`height: ${PILL.h}px;`);
    expect(template).toMatch(new RegExp(`#end\\[data-look="over"\\] #end-wrap \\{[^}]*padding-top: ${PILL.y}px;`));
    const run = readFileSync(path.join(root, "src/lib/reels/finish/run.ts"), "utf8");
    for (const code of [page, run]) expect(code).toMatch(/own(: |\s*= )pillBoxes\(/);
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
