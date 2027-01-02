// Draws a reel's end card (D742) over its clip or after it: page.mjs's draw() calls playEnd, in the
// render and in the board's preview. What is shown, when, and when a logo needs a plate are the
// rules in end.mjs; the three looks' sizes are in the page's styles, by the section's data-look.
import { END_KINDS, endParts, endSpan, needsPlate } from "./end.mjs";

/* global gsap */

const byId = (id) => document.getElementById(id);
const section = byId("end"), under = byId("end-under"), wrap = byId("end-wrap"), bg = byId("end-bg"), veil = byId("end-veil"), card = byId("end-card");
const mark = byId("end-mark"), logo = byId("end-logo"), brand = byId("end-name");
const texts = { line: byId("end-line"), button: byId("end-button"), where: byId("end-where") };

/** A logo is drawn this big, in pixels, to read its colours. */
const LOGO_SAMPLE = 64;
/** The brand's name is shrunk to fit one row, never below this share of its size; past it, it is cut with an ellipsis. */
const NAME_MIN = 0.4;

/** The end card on the page now, or null. */
let shown = null;
/** The logo picture last asked for, kept so drawing again (a word typed in the preview) does not load it again. */
let picture = { src: "", failed: false, plate: false };

/** A picture beside the page in a render (the worker hands its file name); an address on the app's own origin in the preview. */
const address = (name) => (name.startsWith("/") ? name : `assets/${name}`);

/** Whether the loaded logo would be lost on white. Pixels that cannot be read are no error: no plate. */
function readPlate() {
  try {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = LOGO_SAMPLE;
    const ctx = canvas.getContext("2d");
    // Stretched to fill the square, so an opaque picture leaves no see-through pixel.
    ctx.drawImage(logo, 0, 0, LOGO_SAMPLE, LOGO_SAMPLE);
    return needsPlate(ctx.getImageData(0, 0, LOGO_SAMPLE, LOGO_SAMPLE).data);
  } catch {
    return false;
  }
}

/** Shows the logo, or the brand's name: after a skip, and when the logo cannot be drawn. */
function showMark() {
  if (!shown) return;
  const asLogo = shown.mark === "logo" && shown.logo !== null && !picture.failed;
  logo.hidden = !asLogo;
  brand.hidden = asLogo;
  mark.hidden = !asLogo && shown.brandName === "";
  mark.classList.toggle("plate", asLogo && picture.plate);
  fitEnd();
}

logo.addEventListener("load", () => {
  if (logo.naturalWidth > 0 && logo.naturalHeight > 0) picture.plate = readPlate();
  else picture.failed = true;
  showMark();
});
logo.addEventListener("error", () => {
  picture.failed = true;
  // Without its address the picture counts as settled: a render waits for every picture that has one.
  logo.removeAttribute("src");
  showMark();
});

/** Shrinks the brand's name to the room its look gives it. Not on the timeline: worked out again once the fonts have loaded. */
export function fitEnd() {
  brand.style.fontSize = "";
  if (!shown || brand.hidden || brand.scrollWidth <= brand.clientWidth) return;
  const scale = Math.max(NAME_MIN, (brand.clientWidth / brand.scrollWidth) * 0.98);
  brand.style.fontSize = parseFloat(getComputedStyle(brand).fontSize) * scale + "px";
}

/** Takes the end card off the page. */
export function clearEnd() {
  shown = null;
  section.dataset.look = "none";
  gsap.set([under, wrap, bg, veil, card, mark, ...Object.values(texts)], { clearProps: "all" });
}

/**
 * Puts the end card on the page and its steps on the timeline. `end` is cleaned (cleanEnd in
 * end.mjs); null draws nothing, and nothing of it is on the timeline.
 */
export function playEnd(tl, end, clipSeconds, ease) {
  if (!end || !END_KINDS.includes(end.kind)) return;
  shown = end;
  const { kind } = end;
  const { start } = endSpan(kind, clipSeconds);
  const parts = endParts(kind, end.words);
  section.dataset.look = kind;
  for (const [key, el] of Object.entries(texts)) {
    el.textContent = parts[key];
    el.hidden = parts[key] === "";
  }
  brand.textContent = end.brandName;
  // Card blurs the last frame over itself; Full page only opens over it, and keeps its own light page.
  if (end.last) for (const el of kind === "card" ? [under, bg] : [under]) el.style.backgroundImage = `url("${address(end.last)}")`;
  if (end.mark === "logo" && end.logo !== null && address(end.logo) !== picture.src) {
    picture = { src: address(end.logo), failed: false, plate: false };
    logo.src = picture.src;
  }
  showMark();

  const words = Object.values(texts).filter((el) => !el.hidden);
  tl.set([under, wrap], { visibility: "visible" }, start);
  if (kind === "over") {
    // From above.
    tl.fromTo(card, { opacity: 0, y: -140 }, { opacity: 1, y: 0, duration: 0.55, ease }, start);
    if (words.length > 0) tl.fromTo(texts.button, { scale: 0.9 }, { scale: 1, duration: 0.5, ease }, start + 0.2);
  } else if (kind === "card") {
    // The last frame blurs and dims, and the card comes from below.
    tl.fromTo([bg, veil], { opacity: 0 }, { opacity: 1, duration: 0.3, ease }, start);
    tl.fromTo(card, { opacity: 0, y: 90, scale: 0.96 }, { opacity: 1, y: 0, scale: 1, duration: 0.6, ease }, start + 0.05);
    tl.fromTo([mark, ...words], { opacity: 0, y: 20 }, { opacity: 1, y: 0, duration: 0.45, ease, stagger: 0.09 }, start + 0.25);
  } else {
    // The page opens as a circle.
    tl.fromTo(wrap, { clipPath: "circle(0% at 50% 45%)" }, { clipPath: "circle(120% at 50% 45%)", duration: 0.7, ease }, start);
    tl.fromTo(mark, { opacity: 0, scale: 0.8 }, { opacity: 1, scale: 1, duration: 0.6, ease }, start + 0.2);
    if (words.length > 0) tl.fromTo(words, { opacity: 0, y: 26 }, { opacity: 1, y: 0, duration: 0.5, ease, stagger: 0.1 }, start + 0.4);
  }
}
