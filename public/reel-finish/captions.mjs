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
 * @param {{ maxWords: number, maxChars: number }} [limits] when a line is full; each style has its own (styles.mjs)
 * @returns {Array<{ from: number, to: number, start: number, end: number }>} `from` and `to` are word indexes, both included
 */
export function buildLines(words, clipSeconds, limits = LINE_LIMITS) {
  const spans = [];
  let from = 0;
  let chars = 0;
  words.forEach((word, i) => {
    chars += word.text.length + 1;
    const last = i === words.length - 1;
    const pause = last ? 0 : words[i + 1].start - word.end;
    const full = i - from + 1 >= limits.maxWords || chars >= limits.maxChars;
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

/** Joining words that are never stressed, however a model ranks them. English only. */
export const SMALL_WORDS = new Set(("a an the and or but so if of to in on at by for from with as is are was were be been am it its this that these those " +
  "i you he she we they me my your our their his her them us do does did not no yes just very too also than then there here").split(" "));
/** At most one word in this many is stressed. */
export const STRESS_ONE_IN = 5;

const bare = (text) => text.toLowerCase().replace(/[^a-z0-9']/g, "");

/**
 * Picks the stressed words from a model's ranking (D726: a model ranks, code decides).
 * @param {number[]} ranked word indexes, most important first
 * @param {Array<{ from: number, to: number }>} lines the caption lines of the style being drawn
 * @param {Array<{ text: string }>} words the caption words
 * @returns {number[]} word indexes, ascending: one a line at most, never a small joining word, and
 *   no more than one word in five (one, for a clip of fewer than five words)
 */
export function chooseStressed(ranked, lines, words) {
  const most = Math.max(1, Math.floor(words.length / STRESS_ONE_IN));
  const lineOf = (i) => lines.findIndex((l) => i >= l.from && i <= l.to);
  const taken = new Set();
  const chosen = [];
  for (const i of ranked) {
    if (chosen.length >= most) break;
    if (!Number.isInteger(i) || i < 0 || i >= words.length || chosen.includes(i)) continue;
    const line = lineOf(i);
    if (line < 0 || taken.has(line) || SMALL_WORDS.has(bare(words[i].text))) continue;
    taken.add(line);
    chosen.push(i);
  }
  return chosen.sort((a, b) => a - b);
}

/**
 * Whether a word is still wider than the frame at the smallest size it may be drawn at. Worked out
 * from its letters, without a browser, so the worker can say so; the page itself measures the real font.
 * @param {string} text
 * @param {{ size: number, letter: number, pad: number, keySize?: number }} rule the style's (styles.mjs)
 * @param {boolean} [stressed]
 */
export function tooWide(text, rule, stressed = false) {
  const size = (stressed && rule.keySize) || rule.size;
  return text.length * size * rule.letter * FLOOR > SAFE.width - rule.pad;
}
