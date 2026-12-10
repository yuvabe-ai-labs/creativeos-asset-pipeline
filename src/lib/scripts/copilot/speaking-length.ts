import type { ScriptDoc } from "../schema";

// D623 — a Founder-led speaking shot is long enough for its words. The model counts badly (an
// outro of 15 words came back as 5 s), so code raises it; a length is never lowered, and a shot past
// the cap is the copilot's to split.

/** Seconds a spoken word takes, from the founder reels made in production. */
export const SECONDS_PER_WORD = 0.4;
/** D625 — the start and end of a line: a 4 s clip for 8 words (3.2 s of speech) cut James off. */
export const LINE_LEAD_SECONDS = 1;
/** The longest a speaking shot is made: the video model's own limit. */
export const MAX_SPEAKING_SECONDS = 10;

export function speakingSeconds(vo: string): number {
  const words = vo.trim().split(/\s+/).filter(Boolean).length;
  return Math.min(MAX_SPEAKING_SECONDS, Math.ceil(words * SECONDS_PER_WORD + LINE_LEAD_SECONDS));
}

/** For a Founder-led script: each shot where the lead is on screen and speaks, among `only` when
 *  given, raised to fit its words. Any other script comes back as it is. */
export function fitSpeakingLengths(doc: ScriptDoc, only?: ReadonlySet<string>): ScriptDoc {
  if (doc.scriptType !== "founder-led") return doc;
  const lead = doc.cast.find((c) => c.isLead)?.id;
  let changed = false;
  const shots = doc.shots.map((s) => {
    if ((only && !only.has(s.id)) || !lead || !s.onScreen.includes(lead) || !s.vo.trim()) return s;
    const need = speakingSeconds(s.vo);
    if (s.lengthSeconds >= need) return s;
    changed = true;
    return { ...s, lengthSeconds: need };
  });
  return changed ? { ...doc, shots } : doc;
}
