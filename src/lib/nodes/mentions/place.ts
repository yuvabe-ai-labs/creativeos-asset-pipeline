// D619 — a checked mention becomes the same stored chip an operator's @-mention makes.
// D620 — a moment's chip goes after its words; a shot's chip opens the beat.
import type { RosterEntry } from "./roster";
import { findPhrase, dropKey, type MentionBeat } from "./check";
import type { PictureSource } from "@/lib/nodes/resolve-inputs";

const TYPE: Record<PictureSource, string> = {
  avatar: "Avatar", "avatar-sheet": "Avatar sheet", product: "Product", "product-angle": "Product", location: "Location",
  storyboard: "Storyboard", still: "Storyboard", generated: "Composite", sketch: "Sketch", upload: "File",
};

/** How a beat opens when one picture is its whole shot's look: `${SHOT_LEAD}@[…](id)${SHOT_TAIL}`. */
export const SHOT_LEAD = "Using ";
export const SHOT_TAIL = " as the exact visual reference: ";
/** D625 — a storyboard sketch lends only its layout: "the exact visual reference" made Omni copy
 *  the marker drawing (Reel 42 S3 came back cartoonish). */
export const SKETCH_LEAD = "Framed and staged as in ";
export const SKETCH_TAIL = " (its layout only; the footage is photoreal live action): ";
const isSketch = (e: RosterEntry) => e.source === "storyboard" || e.source === "sketch";

const chipOf = (e: RosterEntry) => `@[${`${TYPE[e.source]}: ${e.displayName}`.replace(/[\]\n]/g, " ")}](${e.id})`;

export function placeMentions(beat: MentionBeat, roster: RosterEntry[], dropped: Set<string>): string {
  const spots: { e: RosterEntry; at: number; end: number; moment: boolean }[] = [];
  let shot: RosterEntry | null = null;
  const used = (e: RosterEntry) => shot?.id === e.id || spots.some((s) => s.e.id === e.id);
  for (const m of beat.mentions ?? []) {
    const e = roster.find((r) => r.handle === m.ref);
    if (!e || dropped.has(dropKey(beat.cutId, e.handle))) continue;
    if (used(e)) continue; // one chip per picture per beat
    if (m.role === "shot") {
      if (!shot) shot = e; // the first listed wins
      continue;
    }
    const moment = m.role === "moment";
    // One chip per thing per beat: the first listed wins. Moments are pictures of the shot, not of one thing.
    if (!moment && spots.some((s) => !s.moment && s.e.group === e.group)) continue;
    const phrase = m.phrase.trim();
    const at = findPhrase(beat.text, phrase);
    if (at < 0) continue;
    // A chip never sits inside a possessive: it goes after the 's.
    const bare = at + phrase.length;
    const end = bare + (/^['’]s(?![\p{L}\p{N}])/u.test(beat.text.slice(bare)) ? 2 : 0);
    // Overlapping phrases: the first is kept, except that a moment's words may hold a thing's name.
    if (spots.some((s) => at < s.end && end > s.at && s.moment === moment)) continue;
    spots.push({ e, at, end, moment });
  }
  let text = beat.text;
  // From the end. At the same end the moment goes in first, so the thing's chip sits before it.
  for (const s of [...spots].sort((a, z) => z.end - a.end || Number(z.moment) - Number(a.moment))) {
    text = `${text.slice(0, s.end)} ${chipOf(s.e)}${text.slice(s.end)}`;
  }
  if (!shot) return text;
  return isSketch(shot) ? `${SKETCH_LEAD}${chipOf(shot)}${SKETCH_TAIL}${text}` : `${SHOT_LEAD}${chipOf(shot)}${SHOT_TAIL}${text}`;
}

const lastWord = (t: string) =>
  (t.trim().split(/\s+/).pop() ?? "").toLowerCase().replace(/[^\p{L}\p{N}']+$/u, "").replace(/['’]s$/, "");

const escapeLead = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const LEADING_SHOT = new RegExp(
  `^(?:${escapeLead(SHOT_LEAD)}@\\[[^\\]]+\\]\\([^)]+\\)${escapeLead(SHOT_TAIL)}|${escapeLead(SKETCH_LEAD)}@\\[[^\\]]+\\]\\([^)]+\\)${escapeLead(SKETCH_TAIL)})`,
);

/**
 * Stored chips removed, for the writer to read. A beat's opening shot chip goes with its words. A chip
 * that follows its own words goes (the words stay); one standing alone as the noun is written as its
 * name, so the sentence keeps its noun.
 */
export function withoutChips(input: string): string {
  const text = input.replace(LEADING_SHOT, "");
  return text.replace(/( ?)@\[([^\]]+)\]\([^)]+\)/g, (_m, space: string, label: string, offset: number) => {
    // A Composite's chip marks a moment or a look, never a noun the sentence needs.
    if (label.startsWith("Composite:")) return "";
    const name = label.includes(": ") ? label.slice(label.indexOf(": ") + 2) : label;
    const before = text.slice(0, offset).trimEnd();
    // The words before the chip must end with its name as whole words: "Ana" is not the end of "banana".
    const endsWithName = name !== "" && before.slice(-name.length).toLowerCase() === name.toLowerCase();
    const charBefore = before.slice(0, before.length - name.length).slice(-1);
    const wholeWord = endsWithName && !/[\p{L}\p{N}]/u.test(charBefore);
    const named = wholeWord || (before !== "" && lastWord(before) === lastWord(name));
    return named ? "" : `${space}${name}`;
  });
}
