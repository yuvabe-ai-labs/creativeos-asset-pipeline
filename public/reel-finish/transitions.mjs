// Which cut of a clip gets which transition (D739; D726: a model only suggests, code decides).
// Plain JavaScript with no imports: the finish page runs it in the render and in the board's
// preview, the worker runs it to say what was done, and the tests import the same file.

/** The five transitions, in tile order. */
export const KINDS = ["flash", "leak", "zoom", "whip", "dip"];
/** At most this many cuts are kept; a cut is plain when a sentence ends less than `sentenceLead` s before it. */
export const LIMITS = { maxCuts: 40, sentenceLead: 0.25 };
/** Seconds before (`in`) and after (`out`) a cut. `shift` is in percent of the frame's width. Whip's `scale` covers its
 *  slide and its blur's soft edge: at 1.25 the blur showed a pale band at the trailing edge on a local render, at 1.42 none. */
export const TIMING = {
  flash: { in: 0.1, out: 0.35, peak: 0.9 },
  dip: { in: 0.2, out: 0.3, peak: 1 },
  leak: { in: 0.3, out: 0.5, shift: 40 },
  zoom: { in: 0.25, out: 0.45, scale: 1.18 },
  whip: { in: 0.2, out: 0.35, shift: 12, scale: 1.42, blur: 60 },
};

const isObj = (v) => typeof v === "object" && v !== null && !Array.isArray(v);

/** Keeps what can be used of a model's answer; null when it is not an object with a list of cuts. */
export function cleanTransitions(value) {
  if (!isObj(value) || !Array.isArray(value.cuts)) return null;
  const cuts = [];
  for (const c of value.cuts) {
    if (typeof c !== "number" || !Number.isFinite(c) || c <= 0) continue;
    if (cuts.length && c <= cuts[cuts.length - 1]) continue;
    if (cuts.length >= LIMITS.maxCuts) break;
    cuts.push(c);
  }
  const shots = Number.isInteger(value.shots) && value.shots >= 0 ? value.shots : 0;
  const ranked = Array.isArray(value.ranked)
    ? cuts.map((_, i) => {
        const list = Array.isArray(value.ranked[i]) ? value.ranked[i] : [];
        return [...new Set(list.filter((k) => KINDS.includes(k)))];
      })
    : null;
  const order = [];
  if (Array.isArray(value.order)) for (const i of value.order) if (Number.isInteger(i) && i >= 0 && i < cuts.length && !order.includes(i)) order.push(i);
  for (let i = 0; i < cuts.length; i++) if (!order.includes(i)) order.push(i);
  return { cuts, shots, ranked, order };
}

/** True when the voice is in the middle of a sentence at `cut`: no sentence has just ended there. */
export function midSentence(cut, words) {
  for (let i = 0; i < words.length; i++) {
    if (!/[.!?]$/.test(words[i].text) || words[i].start > cut) continue;
    const next = words[i + 1];
    if (!next || next.start >= cut - LIMITS.sentenceLead) return false;
  }
  return words.length > 0;
}

/** One transition (or null for a plain cut) per cut. `words` are the words heard in the clip, shown or not.
 *  The clip's cuts are taken as they are, whatever the script's shot count (D740). */
export function pickTransitions({ kept, allowed, words }) {
  const cuts = kept ? kept.cuts : [];
  const plain = (why) => ({ perCut: cuts.map(() => null), used: 0, why });
  if (!kept || cuts.length === 0) return plain("no-cuts");
  if (!KINDS.some((k) => allowed.includes(k))) return plain("none-allowed");
  if (!kept.ranked) return plain("not-ranked");
  const limit = Math.ceil(cuts.length / 2);
  const perCut = cuts.map(() => null);
  let used = 0;
  for (const i of kept.order) {
    if (used >= limit) break;
    if (midSentence(cuts[i], words)) continue;
    const kind = kept.ranked[i].find((k) => allowed.includes(k) && k !== perCut[i - 1] && k !== perCut[i + 1]);
    if (!kind) continue;
    perCut[i] = kind;
    used++;
  }
  return { perCut, used, why: "ok" };
}

/** Where each transition plays, clamped inside the clip. A cut at or past the clip's end gives none. */
export function effectSpans(perCut, cuts, clipSeconds) {
  const spans = [];
  perCut.forEach((kind, index) => {
    if (!kind || cuts[index] >= clipSeconds) return;
    const cut = cuts[index];
    spans.push({ kind, index, cut, from: Math.max(0, cut - TIMING[kind].in), to: Math.min(clipSeconds, cut + TIMING[kind].out) });
  });
  return spans;
}
