// The end card's rules (D742): when it shows, how long its words may be, what each look draws and
// when a logo needs a plate behind it. Plain JavaScript with no imports but place.mjs: the finish
// page runs it in the render and in the board's preview, the worker runs it, and the tests import
// the same file.
import { FRAME } from "./place.mjs";

/** The three looks that draw something, in tile order. Anything else is no end card. */
export const END_KINDS = ["over", "card", "full"];
/** `over` shows for the clip's last `overSeconds`; `card` and `full` play for `afterSeconds` once it ends. */
export const END = { overSeconds: 3, afterSeconds: 2.6 };
/** The most characters each word may have. */
export const END_LIMITS = { line: 40, button: 24, where: 32 };

/**
 * Where the end card is on the page's clock. `total` is the finished reel's length. Anything that is
 * not one of the three looks is none.
 */
export function endSpan(kind, clipSeconds) {
  if (kind === "over") {
    const seconds = Math.min(END.overSeconds, clipSeconds);
    return { start: clipSeconds - seconds, seconds, total: clipSeconds };
  }
  if (kind === "card" || kind === "full") return { start: clipSeconds, seconds: END.afterSeconds, total: clipSeconds + END.afterSeconds };
  return { start: 0, seconds: 0, total: clipSeconds };
}

/**
 * Trimmed, inner white space collapsed to one space, line breaks gone. A field that is missing is
 * empty. Null when it is not an object or any field is over its limit: words are never cut short.
 */
export function cleanEndWords(value) {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const out = {};
  for (const [key, limit] of Object.entries(END_LIMITS)) {
    const text = typeof value[key] === "string" ? value[key].replace(/\s+/g, " ").trim() : "";
    if (text.length > limit) return null;
    out[key] = text;
  }
  return out;
}

/** What a look draws. An empty word is left off. */
export function endParts(kind, words) {
  const all = kind === "card" || kind === "full";
  return {
    line: all ? words.line : "",
    button: all || kind === "over" ? words.button : "",
    where: all ? words.where : "",
  };
}

/** The pill's place in the frame while it is up, for the placing: the widest it can be. */
export const PILL = { x: 60, y: 250, w: FRAME.width - 2 * 60, h: 132 };

/** What the captions stay off for the end card (placeLines's `own`): the pill, while it is up. The
 *  other two looks come after the clip, and cover none of it. */
export function pillBoxes(kind, clipSeconds) {
  if (kind !== "over") return [];
  const { start, seconds } = endSpan(kind, clipSeconds);
  return [{ from: start, to: start + seconds, ...PILL }];
}

/**
 * The end card as the page is handed it, with everything that cannot be used dropped. Null when it
 * names no look the page draws, or its words cannot be used. `logo` and `last` name pictures, or null.
 */
export function cleanEnd(value) {
  if (typeof value !== "object" || value === null || !END_KINDS.includes(value.kind)) return null;
  const words = cleanEndWords(value.words);
  if (!words) return null;
  const file = (name) => (typeof name === "string" && name !== "" ? name : null);
  return {
    kind: value.kind, words, mark: value.mark === "logo" ? "logo" : "name",
    brandName: typeof value.brandName === "string" ? value.brandName : "", logo: file(value.logo), last: file(value.last),
  };
}

/** A channel of 0 to 255 as linear light. */
const linear = (c) => (c / 255 <= 0.04045 ? c / 255 / 12.92 : ((c / 255 + 0.055) / 1.055) ** 2.4);

/**
 * Whether a logo needs the dark plate: one with see-through parts whose visible pixels are nearly
 * white would be lost on a light frame. An opaque picture shows on its own background.
 * `rgba` is the logo drawn small (any size), 4 bytes a pixel.
 */
export function needsPlate(rgba) {
  let visible = 0, light = 0;
  for (let i = 0; i + 3 < rgba.length; i += 4) {
    if (rgba[i + 3] < 128) continue;
    visible++;
    light += 0.2126 * linear(rgba[i]) + 0.7152 * linear(rgba[i + 1]) + 0.0722 * linear(rgba[i + 2]);
  }
  if (visible === 0 || visible * 4 === rgba.length) return false;
  return light / visible >= 0.75;
}
