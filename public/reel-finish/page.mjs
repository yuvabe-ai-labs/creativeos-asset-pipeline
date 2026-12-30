// Draws a reel's captions over its clip (D723). The rules are in captions.mjs; this file only puts
// them on the page: one element per line, shown and hidden on the timeline HyperFrames plays.
import { buildLines, fitScale } from "./captions.mjs";

/* global gsap */

// In a render HyperFrames supplies the variables. Opened in a plain browser, ?words=<json> does.
const given = window.__hyperframes ? window.__hyperframes.getVariables() : { words: new URLSearchParams(location.search).get("words") };
const words = JSON.parse(given.words || "[]");
const footage = document.getElementById("footage");
const clipSeconds = parseFloat(footage.dataset.duration);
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
const tl = gsap.timeline({ paused: true });

const lines = buildLines(words, clipSeconds).map((line) => {
  const el = document.createElement("div");
  el.className = "line";
  const wordEls = [];
  for (let i = line.from; i <= line.to; i++) {
    const w = document.createElement("span");
    w.className = "word";
    w.textContent = words[i].text;
    el.appendChild(w);
    wordEls.push(w);
  }
  caps.appendChild(el);
  tl.set(el, { visibility: "visible" }, line.start);
  tl.fromTo(el, { opacity: 0 }, { opacity: 1, duration: FADE_IN, ease }, line.start);
  tl.to(el, { opacity: 0, duration: FADE_OUT, ease: easeIn }, Math.max(line.start, line.end - FADE_OUT));
  tl.set(el, { visibility: "hidden" }, line.end);
  return { el, wordEls };
});

// Sizes are not on the timeline, so they can be worked out again once the font has loaded.
function fitAll() {
  lines.forEach(({ el, wordEls }) => {
    wordEls.forEach((w) => { w.style.fontSize = ""; });
    const base = parseFloat(getComputedStyle(wordEls[0]).fontSize);
    const widths = wordEls.map((w) => w.offsetWidth);
    const gap = parseFloat(getComputedStyle(el).columnGap) || 0;
    const rows = Math.round(el.offsetHeight / wordEls[0].offsetHeight);
    const scale = fitScale({ widestWord: Math.max(...widths), rows, lineWidth: widths.reduce((a, b) => a + b, 0) + gap * (widths.length - 1) });
    if (scale < 1) wordEls.forEach((w) => { w.style.fontSize = base * scale + "px"; });
  });
}
fitAll();
document.fonts.load('600 72px "Gilroy"');
document.fonts.ready.then(fitAll);

window.__timelines = window.__timelines || {};
window.__timelines["main"] = tl;
tl.seek(0);
