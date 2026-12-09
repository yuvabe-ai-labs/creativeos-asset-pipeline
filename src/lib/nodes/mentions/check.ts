// D619 — every mention the writer returns is checked by code before a chip is placed.
import type { RosterEntry } from "./roster";

/** D620 — a thing the beat names, one moment of the shot, or the whole shot's look. */
export type MentionRole = "thing" | "moment" | "shot";
export type Mention = { ref: string; phrase: string; role?: MentionRole };
export type MentionBeat = { cutId: string; text: string; mentions: Mention[] };
export type MentionProblem = { cutId: string; kind: "phrase" | "pronoun" | "unnamed-person" | "guide" | "long" | "shot"; handle: string; phrase: string; detail: string };

/** A moment's words: at most 12 asked, 14 allowed. */
const MOMENT_MAX_WORDS = 14;

const PRONOUN = /^(she|he|her|him|his|hers|they|them|their|it|its|this|that|these|those)$/i;
/** A phrase that is a personal name: capitalised words, not starting with an article or a possessive. */
export const PERSONAL_NAME = /^(?!(the|a|an|her|his|their|our|this|that)\b)[A-Z][\p{L}'-]+( [A-Z0-9][\p{L}0-9'-]*)*$/u;
const GUIDE = new Set(["storyboard", "sketch"]);
const GUIDE_CARD_KINDS = new Set(["storyboard", "style", "logo"]);
/** A sheet of several frames may be a shot's look (when the shot asks to follow it); a style or logo never. */
const NEVER_A_SHOT_KINDS = new Set(["style", "logo"]);

const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");

/** Index of the first occurrence of `phrase` whose edges are word boundaries (no letter or digit touching it). */
function firstWholeWord(text: string, phrase: string, flags: string): number {
  const re = new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegExp(phrase)}(?![\\p{L}\\p{N}])`, `gu${flags}`);
  return re.exec(text)?.index ?? -1;
}

/** Where a mention's words sit in the beat: exact case first, then any case; never inside a longer word. */
export function findPhrase(text: string, phrase: string): number {
  if (!phrase.trim()) return -1;
  const exact = firstWholeWord(text, phrase, "");
  return exact >= 0 ? exact : firstWholeWord(text, phrase, "i");
}

export function checkMentions(beats: MentionBeat[], roster: RosterEntry[]): MentionProblem[] {
  const out: MentionProblem[] = [];
  for (const b of beats) {
    let shots = 0;
    for (const m of b.mentions ?? []) {
      const e = roster.find((r) => r.handle === m.ref);
      if (!e) continue; // the schema enum makes this unreachable; an unknown handle is simply not placed
      const problem = (kind: MentionProblem["kind"], detail: string) => out.push({ cutId: b.cutId, kind, handle: e.handle, phrase: m.phrase, detail });
      const phrase = m.phrase.trim();
      const canvasGuide = GUIDE.has(e.source);
      if (m.role === "shot") {
        if (canvasGuide || (e.cardKind && NEVER_A_SHOT_KINDS.has(e.cardKind))) { problem("guide", `\`${e.handle}\` is a storyboard sketch, a style picture or a brand mark; never list it.`); continue; }
        if (++shots > 1) problem("shot", `Only one "shot" picture per beat; keep the one that fits best and list \`${e.handle}\` as a "moment" or not at all.`);
        continue;
      }
      if (m.role === "moment") {
        if (findPhrase(b.text, phrase) < 0) { problem("phrase", `The words listed for \`${e.handle}\` are not in this beat's text; copy the beat's own words exactly.`); continue; }
        if (PRONOUN.test(phrase)) { problem("pronoun", `The words for \`${e.handle}\` are a pronoun; use the beat's words for that moment.`); continue; }
        if (phrase.split(/\s+/).length > MOMENT_MAX_WORDS) { problem("long", `The moment words for \`${e.handle}\` are too long; use at most 12 words of the beat.`); continue; }
        if (canvasGuide || (e.cardKind && GUIDE_CARD_KINDS.has(e.cardKind))) problem("guide", `\`${e.handle}\` is a storyboard, a sketch, a style picture or a brand mark; never list it as a moment.`);
        continue;
      }
      if (findPhrase(b.text, phrase) < 0) { problem("phrase", `The phrase listed for \`${e.handle}\` is not in this beat's text; copy the beat's own words exactly.`); continue; }
      if (PRONOUN.test(phrase)) { problem("pronoun", `The phrase for \`${e.handle}\` is a pronoun; name it in the text and use that name.`); continue; }
      if (e.unnamedPerson && PERSONAL_NAME.test(phrase)) { problem("unnamed-person", `\`${e.handle}\` is a person with no known name; do not link it to a name.`); continue; }
      if (GUIDE.has(e.source) || (e.cardKind && GUIDE_CARD_KINDS.has(e.cardKind))) problem("guide", `\`${e.handle}\` is a storyboard or sketch; never list it.`);
    }
  }
  return out;
}

const shotNo = (cutOrder: string[], cutId: string) => cutOrder.indexOf(cutId) + 1;

export function retryFeedback(problems: MentionProblem[], cutOrder: string[], whole = true): string {
  const lines = cutOrder
    .map((id) => {
      const ps = problems.filter((p) => p.cutId === id);
      return ps.length ? `Shot ${shotNo(cutOrder, id)} (cutId ${id}):\n${ps.map((p) => `- ${p.detail}`).join("\n")}` : "";
    })
    .filter(Boolean);
  return `Fix only these, keep everything else as it is, and return ${whole ? "the whole plan" : "the beat"} again:\n${lines.join("\n")}`;
}

export function droppedNotes(problems: MentionProblem[], cutOrder: string[]): string[] {
  return problems.map((p) => p.phrase.trim()
    ? `Shot ${shotNo(cutOrder, p.cutId)}: “${p.phrase}” could not be linked to a picture.`
    : `Shot ${shotNo(cutOrder, p.cutId)}: the picture for the whole shot could not be linked.`);
}

/** The key a dropped mention is remembered by: its beat and its picture. */
export const dropKey = (cutId: string, handle: string) => `${cutId}|${handle}`;

const CHIP_ID = /@\[[^\]]*\]\(([^)]+)\)/g;

/**
 * D622 — a connected picture no beat uses is never dropped silently: one note per thing (an avatar's
 * front and sheet, a product's angles, are one). Sketches, style pictures and brand marks are never
 * linked, so they are not reported.
 */
export function unusedNotes(roster: RosterEntry[], beatTexts: string[]): string[] {
  const used = new Set<string>();
  for (const t of beatTexts) for (const m of t.matchAll(CHIP_ID)) {
    const e = roster.find((r) => r.id === m[1]);
    if (e) used.add(e.group);
  }
  const seen = new Set<string>();
  const notes: string[] = [];
  for (const e of roster) {
    if (GUIDE.has(e.source) || e.cardKind === "style" || e.cardKind === "logo") continue;
    if (used.has(e.group) || seen.has(e.group)) continue;
    seen.add(e.group);
    notes.push(`“${e.displayName}” is connected but not used in any shot.`);
  }
  return notes;
}
