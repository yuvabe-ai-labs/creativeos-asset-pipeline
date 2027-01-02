// The finish page as the board's preview (D734). Opened with ?preview=1 inside the app, the page
// takes the clip, the caption words, the ranking, the style, what was found in the clip, the clip's
// kept transitions, the tiles that are on and the end card from the page that frames it, and plays
// its timeline along with the clip, and on past the clip's end for an end card that comes after it
// (D742). It draws nothing itself: page.mjs's draw() does, the same function the worker records, so
// the preview and the finished reel cannot differ. It picks the transitions with the rules the
// worker uses (transitions.mjs, D739), so a tile press redraws at once and asks nobody.
// Nothing is run on load, and its imports are pure, so the tests can import it.
import { cleanEnd, endSpan } from "./end.mjs";
import { cleanLook } from "./place.mjs";
import { cleanTransitions, pickTransitions } from "./transitions.mjs";

/** The end card a message asks for, cleaned as the worker's is, or null. Its logo is an address on the
 *  app's own origin, or none: the page reads the logo's colours, which another origin's picture forbids. */
function previewEnd(value, ownOrigin) {
  const end = cleanEnd(value);
  if (!end) return null;
  const { kind, words, mark, brandName, logo } = end;
  const own = logo !== null && logo.startsWith("/") && URL.canParse(logo, ownOrigin) && new URL(logo, ownOrigin).origin === ownOrigin;
  return { kind, words, mark, brandName, logo: own ? logo : null };
}

/**
 * What a message from the framing page asks to be drawn, or null when it is not for this page:
 * it must come from the app's own origin and be of type "reel-finish".
 * @param {unknown} message
 * @param {string} origin the message's origin
 * @param {string} ownOrigin this page's origin
 * @returns {{ clipUrl: string, words: Array<{ text: string, start: number, end: number }>, ranked: number[], style: string, look: object | null, transitions: object | null, allowed: string[], end: object | null } | null}
 *   `look`: what was found in the clip, cleaned; null when the message has none (a reel finished
 *   before clips were looked at), and the captions are then drawn at home. `transitions`: the
 *   clip's kept cuts and ranking, cleaned; null when it has none, and every cut is plain.
 *   `allowed`: the transition tiles that are on. `end`: the end card, cleaned; null when there is none.
 */
export function previewInputs(message, origin, ownOrigin) {
  if (origin !== ownOrigin || !message || typeof message !== "object" || message.type !== "reel-finish") return null;
  if (typeof message.clipUrl !== "string" || message.clipUrl === "") return null;
  const words = (Array.isArray(message.words) ? message.words : [])
    .filter((w) => w && typeof w.text === "string" && typeof w.start === "number" && typeof w.end === "number")
    .map(({ text, start, end }) => ({ text, start, end }));
  const ranked = (Array.isArray(message.ranked) ? message.ranked : []).filter((i) => Number.isInteger(i));
  const look = message.look && typeof message.look === "object" && !Array.isArray(message.look) ? cleanLook(message.look) : null;
  const transitions = cleanTransitions(message.transitions);
  const allowed = (Array.isArray(message.allowed) ? message.allowed : []).filter((k) => typeof k === "string");
  return { clipUrl: message.clipUrl, words, ranked, style: typeof message.style === "string" ? message.style : "", look, transitions, allowed, end: previewEnd(message.end, ownOrigin) };
}

/**
 * Turns the page into a preview: the clip plays with its own controls, the captions and transitions
 * are drawn again whenever the framing page sends new inputs, and the timeline follows the clip's time.
 * @param {{ footage: HTMLVideoElement, draw: (inputs: object) => { time: (t: number) => void } }} page
 *   draw() takes off what it drew before, so a redraw never leaves an effect behind.
 */
export function startPreview({ footage, draw }) {
  const html = document.documentElement;
  html.classList.add("preview");
  // The caption layer is laid out at 1080 x 1920, as in a render, and scaled to the frame's width.
  const fit = () => html.style.setProperty("--k", String(window.innerWidth / 1080));
  fit();
  window.addEventListener("resize", fit);
  footage.controls = true;
  footage.removeAttribute("src");

  let inputs = null;
  let timeline = null;
  // Set while the clip has ended: `since` is the first animation frame after that.
  let after = null;
  // The page's clock: the clip's own time, and once the clip has ended, on past it for as long as the
  // end card plays, where it holds. An end card over the last shot adds no time, so it stays at the end.
  const clock = (now) => {
    if (!after || !inputs) return footage.currentTime;
    if (now !== undefined) after = { since: after.since ?? now, now };
    const { total } = endSpan(inputs.end?.kind ?? "none", footage.duration);
    return Math.min(total, footage.duration + (after.now - after.since) / 1000);
  };
  const redraw = () => {
    if (!inputs || !(footage.duration > 0)) return;
    // A word timed after the clip's end is never drawn, as in the finished reel.
    const words = inputs.words.filter((w) => w.start < footage.duration);
    // Picked with the words handed here, whatever the style: the run picks with the same words, shown
    // or not, so the preview plays what the finished reel will. With captions off, none are drawn.
    const { perCut } = pickTransitions({ kept: inputs.transitions, allowed: inputs.allowed, words });
    const transitions = inputs.transitions ? { cuts: inputs.transitions.cuts, perCut } : null;
    timeline = draw({ words, style: inputs.style, ranked: inputs.ranked, clipSeconds: footage.duration, look: inputs.look, transitions, end: inputs.end });
    timeline.time(clock());
  };
  footage.addEventListener("loadedmetadata", redraw);
  footage.addEventListener("ended", () => { after = { since: null, now: null }; });
  // Played or moved again: back on the clip's own time.
  const back = () => { after = null; };
  footage.addEventListener("seeking", back);
  footage.addEventListener("play", back);
  window.addEventListener("message", (event) => {
    const next = previewInputs(event.data, event.origin, window.location.origin);
    if (!next) return;
    const sameClip = inputs !== null && inputs.clipUrl === next.clipUrl;
    inputs = next;
    // Another style or tile of the same clip is drawn in place: the clip keeps playing where it is.
    if (sameClip) redraw();
    else {
      back();
      footage.src = next.clipUrl;
    }
  });
  const follow = (now) => {
    if (timeline) timeline.time(clock(now));
    window.requestAnimationFrame(follow);
  };
  window.requestAnimationFrame(follow);
}
