// The finish page as the board's preview (D734). Opened with ?preview=1 inside the app, the page
// takes the clip, the caption words, the ranking, the style and what was found in the clip from the
// page that frames it, and plays its timeline along with the clip. It draws nothing itself:
// page.mjs's draw() does, the same function the worker records, so the preview and the finished
// reel cannot differ. Nothing is run on load, and its one import is pure, so the tests can import it.
import { cleanLook } from "./place.mjs";

/**
 * What a message from the framing page asks to be drawn, or null when it is not for this page:
 * it must come from the app's own origin and be of type "reel-finish".
 * @param {unknown} message
 * @param {string} origin the message's origin
 * @param {string} ownOrigin this page's origin
 * @returns {{ clipUrl: string, words: Array<{ text: string, start: number, end: number }>, ranked: number[], style: string, look: object | null } | null}
 *   `look`: what was found in the clip, cleaned; null when the message has none (a reel finished
 *   before clips were looked at), and the captions are then drawn at home
 */
export function previewInputs(message, origin, ownOrigin) {
  if (origin !== ownOrigin || !message || typeof message !== "object" || message.type !== "reel-finish") return null;
  if (typeof message.clipUrl !== "string" || message.clipUrl === "") return null;
  const words = (Array.isArray(message.words) ? message.words : [])
    .filter((w) => w && typeof w.text === "string" && typeof w.start === "number" && typeof w.end === "number")
    .map(({ text, start, end }) => ({ text, start, end }));
  const ranked = (Array.isArray(message.ranked) ? message.ranked : []).filter((i) => Number.isInteger(i));
  const look = message.look && typeof message.look === "object" && !Array.isArray(message.look) ? cleanLook(message.look) : null;
  return { clipUrl: message.clipUrl, words, ranked, style: typeof message.style === "string" ? message.style : "", look };
}

/**
 * Turns the page into a preview: the clip plays with its own controls, the captions are drawn again
 * whenever the framing page sends new inputs, and the timeline follows the clip's time.
 * @param {{ footage: HTMLVideoElement, draw: (inputs: object) => { time: (t: number) => void }, clear: () => void }} page
 */
export function startPreview({ footage, draw, clear }) {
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
  const redraw = () => {
    if (!inputs || !(footage.duration > 0)) return;
    if (inputs.style === "none") {
      clear();
      timeline = null;
      return;
    }
    // A word timed after the clip's end is never drawn, as in the finished reel.
    const words = inputs.words.filter((w) => w.start < footage.duration);
    timeline = draw({ words, style: inputs.style, ranked: inputs.ranked, clipSeconds: footage.duration, look: inputs.look });
    timeline.time(footage.currentTime);
  };
  footage.addEventListener("loadedmetadata", redraw);
  window.addEventListener("message", (event) => {
    const next = previewInputs(event.data, event.origin, window.location.origin);
    if (!next) return;
    const sameClip = inputs !== null && inputs.clipUrl === next.clipUrl;
    inputs = next;
    // Another style of the same clip is drawn in place: the clip keeps playing where it is.
    if (sameClip) redraw();
    else footage.src = next.clipUrl;
  });
  const follow = () => {
    if (timeline) timeline.time(footage.currentTime);
    window.requestAnimationFrame(follow);
  };
  window.requestAnimationFrame(follow);
}
