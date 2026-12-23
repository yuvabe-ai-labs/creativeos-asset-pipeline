import type { ScriptDoc } from "../schema";

// D623 — how long a line takes to say. D687 — a length someone asked for is theirs: code never
// changes it. It raises lengths only in a Founder-led first draft, estimates the ones a paste left
// out, and otherwise only says which lines may not fit (`tightLines`).

/** Seconds a spoken word takes, from the founder reels made in production. */
export const SECONDS_PER_WORD = 0.4;
/** D625 — the start and end of a line: 4 s clips for lines of 6, 8 and 9 words (2.4–3.6 s of
 *  speech) all cut James off on Omni, which starts speaking late and needs room to finish. */
export const LINE_LEAD_SECONDS = 1.5;
/** D625 — no speaking shot is shorter than this. */
export const MIN_SPEAKING_SECONDS = 5;
/** The longest a speaking shot is made: the video model's own limit. */
export const MAX_SPEAKING_SECONDS = 10;

/** D625 — the words a line takes to say. A number is said a word a digit or so ("Jackfruit365" is
 *  "jackfruit three sixty-five", four words), so each run of digits counts one word per digit, up
 *  to four. Counting it as one word cut James off before "Green Jackfruit Flour". */
export function spokenWords(vo: string): number {
  return vo.trim().split(/\s+/).filter(Boolean).reduce((n, token) => {
    const digits = (token.match(/\d+/g) ?? []).reduce((d, run) => d + Math.min(4, run.length), 0);
    const letters = /\p{L}/u.test(token.replace(/\d+/g, "")) ? 1 : 0;
    return n + Math.max(1, letters + digits);
  }, 0);
}

export function speakingSeconds(vo: string): number {
  const words = spokenWords(vo);
  return Math.min(MAX_SPEAKING_SECONDS, Math.max(MIN_SPEAKING_SECONDS, Math.ceil(words * SECONDS_PER_WORD + LINE_LEAD_SECONDS)));
}

/** D642 — the seconds a line needs, without the one-shot cap: for a line that runs over several
 *  shots or a whole clip. 0 for no words. */
export function neededSeconds(vo: string): number {
  const words = spokenWords(vo);
  return words === 0 ? 0 : Math.max(MIN_SPEAKING_SECONDS, Math.ceil(words * SECONDS_PER_WORD + LINE_LEAD_SECONDS));
}

/** D623 — a Founder-led first draft's shots, among `only` when given, each made long enough to say
 *  its line. A line plays over its own shot and the shots after it in the same beat that have none of
 *  their own, so those count too; what is missing goes on the line's own shot, up to
 *  MAX_SPEAKING_SECONDS. Never run on an edit or a paste (D687). */
export function fitSpeakingLengths(doc: ScriptDoc, only?: ReadonlySet<string>): ScriptDoc {
  const shots = doc.shots.map((s, i) => {
    if ((only && !only.has(s.id)) || !s.vo.trim() || s.lengthSeconds >= MAX_SPEAKING_SECONDS) return s;
    let span = s.lengthSeconds;
    for (let j = i + 1; j < doc.shots.length && !doc.shots[j].vo.trim() && doc.shots[j].beat === s.beat; j++) span += doc.shots[j].lengthSeconds;
    const missing = neededSeconds(s.vo) - span;
    return missing > 0 ? { ...s, lengthSeconds: Math.min(MAX_SPEAKING_SECONDS, s.lengthSeconds + missing) } : s;
  });
  return { ...doc, shots };
}

/** D687 — the most words a shot of this length holds at a natural pace. */
export function wordsThatFit(seconds: number): number {
  return Math.floor(seconds / SECONDS_PER_WORD + 1e-6);
}

export type LineTiming = { id: string; index: number; seconds: number; words: number; fits: number };

/** D687 — each shot's line against the time it has: its own shot and the shots after it in the same
 *  beat that have none of their own, which a line plays over. */
export function lineTimings(doc: ScriptDoc): LineTiming[] {
  return doc.shots.map((s, index) => {
    let seconds = s.lengthSeconds;
    if (s.vo.trim()) for (let j = index + 1; j < doc.shots.length && !doc.shots[j].vo.trim() && doc.shots[j].beat === s.beat; j++) seconds += doc.shots[j].lengthSeconds;
    seconds = Math.round(seconds * 10) / 10;
    return { id: s.id, index, seconds, words: spokenWords(s.vo), fits: wordsThatFit(seconds) };
  });
}

/** D687 — the lines with more words than their time holds, among `only` when given. Said, never fixed. */
export function tightLines(doc: ScriptDoc, only?: ReadonlySet<string>): LineTiming[] {
  return lineTimings(doc).filter((t) => t.words > t.fits && (!only || only.has(t.id)));
}
