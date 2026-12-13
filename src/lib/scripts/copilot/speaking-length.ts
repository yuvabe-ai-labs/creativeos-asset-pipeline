import type { ScriptDoc } from "../schema";

// D623 — a Founder-led speaking shot is long enough for its words. The model counts badly (an
// outro of 15 words came back as 5 s), so code raises it; a length is never lowered, and a shot past
// the cap is the copilot's to split.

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

/** D623, D642 — every script, any type: each shot with a line, among `only` when given, made long
 *  enough to say it. A line plays over its own shot and the shots after it in the same beat that
 *  have none of their own, so those count too; what is missing goes on the line's own shot, up to
 *  MAX_SPEAKING_SECONDS. A length is never lowered. `raised` names the shots made longer. */
export function fitSpeakingLengthsReport(doc: ScriptDoc, only?: ReadonlySet<string>): { doc: ScriptDoc; raised: string[] } {
  const shots = [...doc.shots];
  const raised: string[] = [];
  shots.forEach((s, i) => {
    if ((only && !only.has(s.id)) || !s.vo.trim()) return;
    let span = s.lengthSeconds;
    for (let j = i + 1; j < shots.length && !shots[j].vo.trim() && shots[j].beat === s.beat; j++) span += shots[j].lengthSeconds;
    const missing = neededSeconds(s.vo) - span;
    if (missing <= 0 || s.lengthSeconds >= MAX_SPEAKING_SECONDS) return;
    shots[i] = { ...s, lengthSeconds: Math.min(MAX_SPEAKING_SECONDS, s.lengthSeconds + missing) };
    raised.push(s.id);
  });
  return raised.length ? { doc: { ...doc, shots }, raised } : { doc, raised };
}

export function fitSpeakingLengths(doc: ScriptDoc, only?: ReadonlySet<string>): ScriptDoc {
  return fitSpeakingLengthsReport(doc, only).doc;
}
