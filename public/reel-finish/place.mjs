// Where a shot's captions go, so they stay off faces and the product's label (D738; D726: a model
// only finds, code decides). Plain JavaScript with no imports but captions.mjs: the finish page runs
// this in the render and in the board's preview, the worker runs it to say what was moved, and the
// tests import the same file. Nothing here measures drawn text, so the three cannot differ.
import { SAFE } from "./captions.mjs";

/** The frame every box and rectangle here is in. Pixels. */
export const FRAME = { width: 1080, height: 1920 };
/** The bottom edge of a line at home, by a style's `where` (the page's CSS: bottom 420px, and Slam's 860px). */
export const HOME = { low: FRAME.height - SAFE.bottom, middle: 1060 };
/**
 * `step`: captions move by this many pixels at a time. `weight`: how much covering each kind costs.
 * `far`: the cost of moving one pixel from home, so the nearest clear place wins. `over`: the share
 * of a face or a label a line may cover before its shot has no clear place. `margin`: the room kept
 * around a line. `wide`: a line's letters are counted this much wider than the style's average
 * letter, so a line of wide letters (m, w) that the page wraps to two rows is counted as two.
 * `maxBoxes`, `maxFrames`: the most kept of what a model found.
 */
export const PLACE = { step: 20, weight: { face: 6, label: 3, product: 0.5 }, far: 0.0003, over: { face: 0.1, label: 0.25 }, margin: 12, wide: 1.15, maxBoxes: 12, maxFrames: 80 };

const KINDS = ["face", "label", "product"];
const isObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);

function cleanBox(box) {
  if (!isObj(box) || !KINDS.includes(box.kind)) return null;
  if (![box.x, box.y, box.w, box.h].every(Number.isFinite) || box.w <= 0 || box.h <= 0) return null;
  const x = Math.max(0, box.x), y = Math.max(0, box.y);
  const w = Math.min(FRAME.width, box.x + box.w) - x, h = Math.min(FRAME.height, box.y + box.h) - y;
  return w > 0 && h > 0 ? { kind: box.kind, x, y, w, h } : null;
}

/**
 * What was found in a clip, with everything that cannot be used dropped: no box reaches the page
 * without passing through here.
 * @param {unknown} value `{ cuts: number[], frames: [{ t, found: [{ kind, x, y, w, h }] }] }`, or anything at all
 * @returns {{ cuts: number[], frames: Array<{ t: number, found: Array<{ kind: "face" | "label" | "product", x: number, y: number, w: number, h: number }> }> }}
 *   cut times above 0, ascending, once each; frames with a time; boxes of the three kinds, clipped to the frame
 */
export function cleanLook(value) {
  if (!isObj(value)) return { cuts: [], frames: [] };
  const cuts = [...new Set((Array.isArray(value.cuts) ? value.cuts : []).filter((t) => Number.isFinite(t) && t > 0))].sort((a, b) => a - b);
  const frames = (Array.isArray(value.frames) ? value.frames : [])
    .filter((f) => isObj(f) && Number.isFinite(f.t) && f.t >= 0)
    .slice(0, PLACE.maxFrames)
    .map((f) => ({ t: f.t, found: (Array.isArray(f.found) ? f.found : []).map(cleanBox).filter(Boolean).slice(0, PLACE.maxBoxes) }));
  return { cuts, frames };
}

/**
 * The rectangle a caption line takes at home, worked out from its letters as tooWide does
 * (captions.mjs), so the page and the worker agree. It errs large: letters are counted wide
 * (PLACE.wide), a line the page shrinks to fit is counted at full size, and a line of more than two
 * rows as two. One word never wraps (the page shrinks it), so it is always one row.
 * @param {{ from: number, to: number }} line word indexes, both included
 * @param {Array<{ text: string }>} words the caption words
 * @param {{ size: number, letter: number, pad: number, where: "low" | "middle", keySize?: number }} rule the style's (styles.mjs)
 * @param {number[]} stressed the stressed words' indexes
 * @returns {{ x: number, y: number, w: number, h: number }}
 */
export function lineRect(line, words, rule, stressed) {
  let letters = 0, tallest = rule.size;
  for (let i = line.from; i <= line.to; i++) {
    const size = (stressed.includes(i) && rule.keySize) || rule.size;
    letters += words[i].text.length * size * rule.letter;
    tallest = Math.max(tallest, size);
  }
  const oneRow = letters * PLACE.wide + (line.to - line.from) * (rule.size / 3) + rule.pad;
  const rows = line.to > line.from && oneRow > SAFE.width ? 2 : 1;
  const w = Math.min(oneRow, SAFE.width), h = rows * tallest * 1.12 + rule.pad / 2;
  const m = PLACE.margin;
  return { x: (FRAME.width - w) / 2 - m, y: HOME[rule.where] - h - m, w: w + 2 * m, h: h + 2 * m };
}

/** The share of `box` that `rect` covers. */
function share(rect, box) {
  const ix = Math.min(rect.x + rect.w, box.x + box.w) - Math.max(rect.x, box.x);
  const iy = Math.min(rect.y + rect.h, box.y + box.h) - Math.max(rect.y, box.y);
  return ix > 0 && iy > 0 ? (ix * iy) / (box.w * box.h) : 0;
}

/**
 * Places a clip's caption lines. Captions move only on a cut: a shot is the span between two cuts,
 * and every line in it moves up or down by the same amount, to the nearest place inside the safe
 * area that covers least of what was found. A shot with no place clear of a face or the label has
 * its captions left off. `own` are the page's own boxes (the end card's pill), each up from `from` to
 * `to`: a line up at any time in that span stays clear of all of it, or its shot's captions are left off.
 * @param {{ lines: Array<{ start: number, end: number }>, rects: Array<{ x: number, y: number, w: number, h: number }>,
 *   look: { cuts: number[], frames: Array<{ t: number, found: Array<{ kind: string, x: number, y: number, w: number, h: number }> }> }, clipSeconds: number,
 *   own?: Array<{ from: number, to: number, x: number, y: number, w: number, h: number }> }} args
 *   `rects[i]` is `lines[i]` at home (lineRect); `look` is a cleaned look (cleanLook)
 * @returns {{ perLine: Array<{ dy: number, off: boolean }>, shots: number, moved: number, off: number }}
 *   `dy`: pixels to move a line by, negative is up. `shots` counts the shots that have a line,
 *   `moved` those whose captions moved, `off` those left off.
 */
export function placeLines({ lines, rects, look, clipSeconds, own = [] }) {
  const perLine = lines.map(() => ({ dy: 0, off: false }));
  const out = { perLine, shots: 0, moved: 0, off: 0 };
  const edges = [0, ...look.cuts.filter((t) => t < clipSeconds), Infinity];
  for (let s = 0; s + 1 < edges.length; s++) {
    const from = edges[s], to = edges[s + 1];
    const mine = lines.flatMap((l, i) => { const mid = (l.start + l.end) / 2; return mid >= from && mid < to ? [i] : []; });
    if (mine.length === 0) continue;
    out.shots++;
    const inShot = look.frames.filter((f) => f.t >= from && f.t < to);
    // The own boxes each line is up with: those count even where no frame was looked at.
    const up = mine.map((i) => own.filter((o) => o.from < lines[i].end && o.to > lines[i].start));
    if (inShot.length === 0 && up.every((boxes) => boxes.length === 0)) continue;
    // What each line is placed against: the frames seen while it is up, or the shot's nearest one.
    const seen = mine.map((i) => {
      if (inShot.length === 0) return [];
      const during = inShot.filter((f) => f.t >= lines[i].start && f.t <= lines[i].end);
      return during.length > 0 ? during : [inShot.reduce((a, b) => (Math.abs(b.t - lines[i].start) < Math.abs(a.t - lines[i].start) ? b : a))];
    });
    const at = (i, dy) => ({ x: rects[i].x, y: rects[i].y + dy, w: rects[i].w, h: rects[i].h });
    const cost = (dy) => mine.reduce((sum, i, n) => {
      const rect = at(i, dy);
      const found = seen[n].reduce((c, f) => c + f.found.reduce((k, b) => k + PLACE.weight[b.kind] * share(rect, b), 0), 0) / (seen[n].length || 1);
      // Touching an own box at all costs as much as a whole face: a clear place a step further on wins.
      return sum + found + up[n].reduce((k, o) => { const s = share(rect, o); return k + (s > 0 ? PLACE.weight.face * (1 + s) : 0); }, 0);
    }, 0) + Math.abs(dy) * PLACE.far;
    // Every line of the shot stays inside the safe area; a line already past an edge never moves further out.
    const lo = Math.min(0, Math.max(...mine.map((i) => SAFE.top - rects[i].y)));
    const hi = Math.max(0, Math.min(...mine.map((i) => FRAME.height - SAFE.bottom - (rects[i].y + rects[i].h))));
    let best = { dy: 0, cost: cost(0) };
    for (let dy = Math.ceil(lo / PLACE.step) * PLACE.step; dy <= hi; dy += PLACE.step) {
      const c = cost(dy);
      if (c < best.cost - 1e-9) best = { dy, cost: c };
    }
    const covered = mine.some((i, n) => seen[n].some((f) => f.found.some((b) => PLACE.over[b.kind] !== undefined && share(at(i, best.dy), b) >= PLACE.over[b.kind]))
      || up[n].some((o) => share(at(i, best.dy), o) > 0));
    mine.forEach((i) => { perLine[i] = { dy: covered ? 0 : best.dy, off: covered }; });
    if (covered) out.off++;
    else if (best.dy !== 0) out.moved++;
  }
  return out;
}
