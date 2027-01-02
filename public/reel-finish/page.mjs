// Draws a reel's captions over its clip (D723, D734). The rules are in captions.mjs and styles.mjs;
// this file only puts them on the page: one element per line, shown and hidden on the timeline
// HyperFrames plays. Each style adds its own steps for the word being said. It also plays the
// transitions over the clip's cuts (D739), under the captions; which cut gets which is decided
// before the page is drawn (transitions.mjs), and this file only plays them. The end card (D742) is
// drawn by end-draw.mjs, on the same timeline.
import { buildLines, chooseStressed, fitScale } from "./captions.mjs";
import { cleanEnd, pillBoxes } from "./end.mjs";
import { clearEnd, fitEnd, playEnd } from "./end-draw.mjs";
import { cleanLook, lineRect, placeLines } from "./place.mjs";
import { startPreview } from "./preview.mjs";
import { FALLBACK_STYLE, STYLE_RULES } from "./styles.mjs";
import { effectSpans, KINDS, TIMING } from "./transitions.mjs";

/* global gsap */

const footage = document.getElementById("footage");
const caps = document.getElementById("caps");
const fx = { flash: document.getElementById("fx-flash"), dip: document.getElementById("fx-dip"), leak: document.getElementById("fx-leak") };
const blurNode = document.getElementById("hblur-n");

// The design system's easing, cubic-bezier(0.22, 1, 0.36, 1): no springs.
function bezier(x1, y1, x2, y2) {
  const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx;
  const cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by;
  return (x) => {
    let t = x;
    for (let i = 0; i < 8; i++) {
      const e = ((ax * t + bx) * t + cx) * t - x, d = (3 * ax * t + 2 * bx) * t + cx;
      if (Math.abs(e) < 1e-6 || Math.abs(d) < 1e-6) break;
      t -= e / d;
    }
    t = Math.min(1, Math.max(0, t));
    return ((ay * t + by) * t + cy) * t;
  };
}
const ease = bezier(0.22, 1, 0.36, 1);
const easeIn = (x) => 1 - ease(1 - x);

const FADE_IN = 0.12, FADE_OUT = 0.1;
/** The lines on the page now, kept so their sizes can be worked out again once the fonts have loaded. */
let drawn = [];

/** Slam shows one bare word: the comma or full stop after it is not drawn. */
const shownText = (text, kind) => (kind === "slam" ? text.replace(/[.,!?;:]+$/, "") || text : text);

function wordEl(text, stressed) {
  const el = document.createElement("span");
  el.className = stressed ? "word key" : "word";
  const bg = document.createElement("span");
  bg.className = "bg";
  const tx = document.createElement("span");
  tx.className = "tx";
  tx.textContent = text;
  el.append(bg, tx);
  return { el, bg };
}

/** The steps a style adds for one word, at the moment it is said. */
function sayWord(tl, kind, { el, bg }, word, nextStart, lineStart) {
  if (kind === "highlight") {
    // The backing sits behind the word being said, and leaves when the next word starts.
    tl.set(bg, { opacity: 1 }, word.start);
    tl.set(bg, { opacity: 0 }, Math.max(word.start, nextStart));
  } else if (kind === "karaoke") {
    // Dim until said; the stressed word lights up in yellow.
    tl.set(el, { color: el.classList.contains("key") ? "#ffca2d" : "#ffffff" }, word.start);
  } else if (kind === "editorial") {
    tl.fromTo(el, { opacity: 0, y: 18 }, { opacity: 1, y: 0, duration: 0.28, ease }, Math.max(lineStart, word.start - 0.04));
  }
}

// How many rows the words take: a word that starts left of the one before it began a new row.
const rowsOf = (wordEls) => wordEls.reduce((rows, w, i) => rows + (i > 0 && w.offsetLeft <= wordEls[i - 1].offsetLeft ? 1 : 0), 1);

// Sizes are not on the timeline, so they can be worked out again once the fonts have loaded.
function fitAll() {
  drawn.forEach(({ box, wordEls }) => {
    wordEls.forEach((w) => { w.style.fontSize = ""; });
    const bases = wordEls.map((w) => parseFloat(getComputedStyle(w).fontSize));
    const boxStyle = getComputedStyle(box);
    // A backing's own padding takes room the words cannot use.
    const pad = parseFloat(boxStyle.paddingLeft) + parseFloat(boxStyle.paddingRight);
    const widths = wordEls.map((w) => w.offsetWidth);
    const gap = parseFloat(boxStyle.columnGap) || 0;
    const scale = fitScale({ widestWord: Math.max(...widths) + pad, rows: rowsOf(wordEls), lineWidth: widths.reduce((a, b) => a + b, 0) + gap * (widths.length - 1) + 2 * pad });
    if (scale < 1) wordEls.forEach((w, i) => { w.style.fontSize = bases[i] * scale + "px"; });
  });
}

/** The timeline drawn last, stopped when the page is drawn again. */
let current = null;

/** Whip's sideways blur on the footage: the filter is on only while there is blur to draw. */
function setBlur(x) {
  blurNode.setAttribute("stdDeviation", x.toFixed(1) + " 0");
  footage.style.filter = x > 0.3 ? "url(#hblur)" : "";
}

/** The transitions handed to the page, or null: every cut is plain. A kind the page does not play is a plain cut. */
function cleanPerCut(transitions) {
  if (!transitions || !Array.isArray(transitions.cuts) || !Array.isArray(transitions.perCut)) return null;
  if (!transitions.cuts.every((c) => typeof c === "number" && Number.isFinite(c))) return null;
  return { cuts: transitions.cuts, perCut: transitions.cuts.map((_, i) => (KINDS.includes(transitions.perCut[i]) ? transitions.perCut[i] : null)) };
}

/**
 * Adds each transition to the timeline. Every effect builds to its peak on the cut (the page's
 * easeIn) and settles after it (ease): the cut is already in the clip, and the effect hides it.
 * Nothing here touches the captions: they are on the layer above, in their own place and time.
 */
function playTransitions(tl, transitions, clipSeconds) {
  const given = cleanPerCut(transitions);
  if (!given) return;
  const blur = { x: 0 };
  const onBlur = () => setBlur(blur.x);
  for (const { kind, index, cut, from, to } of effectSpans(given.perCut, given.cuts, clipSeconds)) {
    const t = TIMING[kind];
    const rise = cut - from, fall = to - cut;
    // Leak and whip go one way on one cut and the other way on the next.
    const side = index % 2 ? 1 : -1;
    if (kind === "flash" || kind === "dip") {
      tl.fromTo(fx[kind], { opacity: 0 }, { opacity: t.peak, duration: rise, ease: easeIn }, from);
      tl.fromTo(fx[kind], { opacity: t.peak }, { opacity: 0, duration: fall, ease, immediateRender: false }, cut);
    } else if (kind === "leak") {
      tl.fromTo(fx.leak, { opacity: 0, xPercent: side * t.shift }, { opacity: 1, xPercent: 0, duration: rise, ease: easeIn }, from);
      tl.fromTo(fx.leak, { opacity: 1, xPercent: 0 }, { opacity: 0, xPercent: -side * t.shift, duration: fall, ease, immediateRender: false }, cut);
    } else if (kind === "zoom") {
      tl.fromTo(footage, { scale: 1 }, { scale: t.scale, duration: rise, ease: easeIn }, from);
      tl.fromTo(footage, { scale: t.scale }, { scale: 1, duration: fall, ease, immediateRender: false }, cut);
    } else if (kind === "whip") {
      // Enlarged while it slides, so no edge of the frame shows: at every moment the picture
      // reaches further past each side than it has slid.
      tl.fromTo(footage, { scale: 1, xPercent: 0 }, { scale: t.scale, xPercent: side * t.shift, duration: rise, ease: easeIn }, from);
      tl.fromTo(footage, { scale: t.scale, xPercent: -side * t.shift }, { scale: 1, xPercent: 0, duration: fall, ease, immediateRender: false }, cut);
      tl.fromTo(blur, { x: 0 }, { x: t.blur, duration: rise, ease: easeIn, onUpdate: onBlur }, from);
      tl.fromTo(blur, { x: t.blur }, { x: 0, duration: fall, ease, immediateRender: false, onUpdate: onBlur }, cut);
    }
  }
}

/** Takes the captions, the transitions and the end card off the page: the footage and every layer go back as they were. */
export function clear() {
  if (current) current.kill();
  current = null;
  caps.replaceChildren();
  drawn = [];
  gsap.set(footage, { clearProps: "transform" });
  gsap.set(Object.values(fx), { clearProps: "all" });
  setBlur(0);
  clearEnd();
}

/**
 * Draws the captions and gives back their timeline. Drawing again replaces what was drawn.
 * @param {{ words: Array<{ text: string, start: number, end: number }>, style: string, stressed?: number[], ranked?: number[], clipSeconds: number, look?: unknown, transitions?: { cuts: number[], perCut: Array<string | null> } | null, end?: unknown }} inputs
 *   `stressed` holds the stressed words' indexes, as the worker chose them. The preview hands
 *   `ranked` instead, and the same rule picks from it here, on this style's lines. A style this
 *   page does not know is drawn as the fallback. `look` is what was found in the clip (D738):
 *   each shot's captions move off faces and the product's label, and a shot with no clear place
 *   has none. With no look, every line is drawn at home. `style` "none" draws no captions.
 *   `transitions`: the clip's cuts and the transition on each (null for a plain cut); null, every cut is plain.
 *   `end`: the end card (cleanEnd in end.mjs), or null for none. The captions stay off its pill.
 */
export function draw({ words, style, stressed, ranked, clipSeconds, look, transitions, end }) {
  const kind = STYLE_RULES[style] ? style : FALLBACK_STYLE;
  const lines = style === "none" ? [] : buildLines(words, clipSeconds, STYLE_RULES[kind]);
  const chosen = stressed ?? chooseStressed(ranked ?? [], lines, words);
  // Highlight marks only the word being said; the other three mark the stressed word.
  const marked = new Set(kind === "highlight" ? [] : chosen);
  clear();
  caps.dataset.style = kind;
  const tl = gsap.timeline({ paused: true });
  current = tl;
  // Where each line goes is worked out from its letters (place.mjs), never measured here, so the
  // worker, which runs the same function on the same lines, says exactly what this page does.
  const rects = lines.map((line) => lineRect(line, words, STYLE_RULES[kind], chosen));
  const ending = cleanEnd(end);
  const places = placeLines({ lines, rects, look: cleanLook(look), clipSeconds, own: pillBoxes(ending?.kind ?? "none", clipSeconds) }).perLine;

  drawn = lines.flatMap((line, n) => {
    // A shot with no clear place: its captions are left off.
    if (places[n].off) return [];
    const el = document.createElement("div");
    el.className = "line";
    // A line's own bottom edge is its home; up is a positive bottom.
    if (places[n].dy !== 0) el.style.bottom = -places[n].dy + "px";
    const box = document.createElement("div");
    box.className = "box";
    el.appendChild(box);
    const parts = [];
    for (let i = line.from; i <= line.to; i++) {
      const part = wordEl(shownText(words[i].text, kind), marked.has(i));
      box.appendChild(part.el);
      parts.push(part);
    }
    caps.appendChild(el);

    tl.set(el, { visibility: "visible" }, line.start);
    if (kind === "slam") tl.fromTo(el, { opacity: 0, scale: 1.18 }, { opacity: 1, scale: 1, duration: 0.2, ease }, line.start);
    else if (kind === "karaoke") tl.fromTo(el, { opacity: 0, y: 22 }, { opacity: 1, y: 0, duration: 0.22, ease }, line.start);
    else tl.fromTo(el, { opacity: 0 }, { opacity: 1, duration: FADE_IN, ease }, line.start);
    parts.forEach((part, n) => {
      const i = line.from + n;
      sayWord(tl, kind, part, words[i], i < line.to ? words[i + 1].start : line.end, line.start);
    });
    tl.to(el, { opacity: 0, duration: FADE_OUT, ease: easeIn }, Math.max(line.start, line.end - FADE_OUT));
    tl.set(el, { visibility: "hidden" }, line.end);
    return [{ box, wordEls: parts.map((p) => p.el) }];
  });

  playTransitions(tl, transitions, clipSeconds);
  playEnd(tl, ending, clipSeconds, ease);
  fitAll();
  window.__timelines = window.__timelines || {};
  window.__timelines["main"] = tl;
  tl.seek(0);
  return tl;
}

function parseList(text) {
  try {
    const list = JSON.parse(text || "[]");
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

/** What was found in the clip, the transitions or the end card, from their JSON text. Anything else is null; draw() cleans it. */
function parseObject(text) {
  try {
    return JSON.parse(text || "null");
  } catch {
    return null;
  }
}

// In a render HyperFrames supplies the variables. Opened in a plain browser, the address does:
// ?words=<json>&style=slam&stressed=[2]&look=<json>&transitions=<json>&end=<json>. With ?preview=1 the page waits to be told (preview.mjs).
const query = new URLSearchParams(location.search);
if (query.has("preview") && !window.__hyperframes) {
  // Inside the app, as the board's preview: the framing page supplies the clip and the words.
  startPreview({ footage, draw });
} else {
  const given = window.__hyperframes ? window.__hyperframes.getVariables() : { words: query.get("words"), style: query.get("style"), stressed: query.get("stressed"), look: query.get("look"), transitions: query.get("transitions"), end: query.get("end") };
  draw({ words: parseList(given.words), style: given.style || FALLBACK_STYLE, stressed: parseList(given.stressed), clipSeconds: parseFloat(footage.dataset.duration), look: parseObject(given.look), transitions: parseObject(given.transitions), end: parseObject(given.end) });
}

document.fonts.load('600 72px "Gilroy"');
document.fonts.load('600 150px "Clash Display"');
document.fonts.ready.then(() => { fitAll(); fitEnd(); });
