// The rules a reel's caption lines are broken and sized by (D726: a model only finds or ranks; code
// decides). Plain JavaScript with no imports: the finish page loads this file in the browser, on the
// worker and in the app's preview, and the tests import the same file.

/** A line is full at this many words, or once it holds this many characters (a word counts its length plus one). */
export const LINE_LIMITS = { maxWords: 3, maxChars: 18 };
/** A silence longer than this before the next word ends the line. Seconds. */
export const PAUSE = 0.28;
/** How long a line stays after its last word. Seconds. */
export const HOLD = 0.45;
/** A line is never drawn smaller than this share of its style's size. */
export const FLOOR = 0.55;
/** The part of a 1080 x 1920 frame captions stay inside. Pixels. */
export const SAFE = { top: 220, bottom: 420, side: 60, width: 960 };

const GAP = 0.02;

/**
 * Breaks the heard words into caption lines.
 * @param {Array<{ text: string, start: number, end: number }>} words
 * @param {number} clipSeconds the clip's length
 * @returns {Array<{ from: number, to: number, start: number, end: number }>} `from` and `to` are word indexes, both included
 */
export function buildLines(words, clipSeconds) {
  const spans = [];
  let from = 0;
  let chars = 0;
  words.forEach((word, i) => {
    chars += word.text.length + 1;
    const last = i === words.length - 1;
    const pause = last ? 0 : words[i + 1].start - word.end;
    const full = i - from + 1 >= LINE_LIMITS.maxWords || chars >= LINE_LIMITS.maxChars;
    if (/[.!?]$/.test(word.text) || pause > PAUSE || full || last) {
      spans.push([from, i]);
      from = i + 1;
      chars = 0;
    }
  });
  return spans.map(([a, b], n) => {
    const next = n + 1 < spans.length ? words[spans[n + 1][0]].start : Infinity;
    return { from: a, to: b, start: words[a].start, end: Math.min(words[b].end + HOLD, next - GAP, clipSeconds - GAP) };
  });
}

/**
 * The size to draw a line at, as a share of its style's size: 1 when it fits.
 * @param {{ widestWord: number, rows: number, lineWidth: number }} measured at full size, in pixels:
 *   its widest word, how many rows it takes, and its width if it were on one row
 */
export function fitScale({ widestWord, rows, lineWidth }) {
  let scale = widestWord > SAFE.width ? SAFE.width / widestWord : 1;
  if (rows > 2) scale = Math.min(scale, (2 * SAFE.width) / lineWidth);
  return Math.max(FLOOR, scale);
}
