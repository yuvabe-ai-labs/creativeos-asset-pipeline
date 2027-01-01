// Draws a reel's captions over its clip (D723, D734). The rules are in captions.mjs and styles.mjs;
// this file only puts them on the page: one element per line, shown and hidden on the timeline
// HyperFrames plays. Each style adds its own steps for the word being said.
import { buildLines, chooseStressed, fitScale } from "./captions.mjs";
import { cleanLook, lineRect, placeLines } from "./place.mjs";
import { startPreview } from "./preview.mjs";
import { FALLBACK_STYLE, STYLE_RULES } from "./styles.mjs";

/* global gsap */

const footage = document.getElementById("footage");
const caps = document.getElementById("caps");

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

/** Takes the captions off the page. */
export function clear() {
  caps.replaceChildren();
  drawn = [];
}

/**
 * Draws the captions and gives back their timeline. Drawing again replaces what was drawn.
 * @param {{ words: Array<{ text: string, start: number, end: number }>, style: string, stressed?: number[], ranked?: number[], clipSeconds: number, look?: unknown }} inputs
 *   `stressed` holds the stressed words' indexes, as the worker chose them. The preview hands
 *   `ranked` instead, and the same rule picks from it here, on this style's lines. A style this
 *   page does not know is drawn as the fallback. `look` is what was found in the clip (D738):
 *   each shot's captions move off faces and the product's label, and a shot with no clear place
 *   has none. With no look, every line is drawn at home.
 */
export function draw({ words, style, stressed, ranked, clipSeconds, look }) {
  const kind = STYLE_RULES[style] ? style : FALLBACK_STYLE;
  const lines = buildLines(words, clipSeconds, STYLE_RULES[kind]);
  const chosen = stressed ?? chooseStressed(ranked ?? [], lines, words);
  // Highlight marks only the word being said; the other three mark the stressed word.
  const marked = new Set(kind === "highlight" ? [] : chosen);
  clear();
  caps.dataset.style = kind;
  const tl = gsap.timeline({ paused: true });
  // Where each line goes is worked out from its letters (place.mjs), never measured here, so the
  // worker, which runs the same function on the same lines, says exactly what this page does.
  const rects = lines.map((line) => lineRect(line, words, STYLE_RULES[kind], chosen));
  const places = placeLines({ lines, rects, look: cleanLook(look), clipSeconds }).perLine;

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

/** What was found in the clip, from its JSON text. Anything else is "not looked at"; draw() cleans it. */
function parseLook(text) {
  try {
    return JSON.parse(text || "null");
  } catch {
    return null;
  }
}

// In a render HyperFrames supplies the variables. Opened in a plain browser, the address does:
// ?words=<json>&style=slam&stressed=[2]&look=<json>. With ?preview=1 the page waits to be told (preview.mjs).
const query = new URLSearchParams(location.search);
if (query.has("preview") && !window.__hyperframes) {
  // Inside the app, as the board's preview: the framing page supplies the clip and the words.
  startPreview({ footage, draw, clear });
} else {
  const given = window.__hyperframes ? window.__hyperframes.getVariables() : { words: query.get("words"), style: query.get("style"), stressed: query.get("stressed"), look: query.get("look") };
  draw({ words: parseList(given.words), style: given.style || FALLBACK_STYLE, stressed: parseList(given.stressed), clipSeconds: parseFloat(footage.dataset.duration), look: parseLook(given.look) });
}

document.fonts.load('600 72px "Gilroy"');
document.fonts.load('600 150px "Clash Display"');
document.fonts.ready.then(fitAll);
