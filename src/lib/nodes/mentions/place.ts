// D619 — a checked mention becomes the same stored chip an operator's @-mention makes.
import type { RosterEntry } from "./roster";
import { findPhrase, dropKey, type MentionBeat } from "./check";
import type { PictureSource } from "@/lib/nodes/resolve-inputs";

const TYPE: Record<PictureSource, string> = {
  avatar: "Avatar", "avatar-sheet": "Avatar sheet", product: "Product", "product-angle": "Product", location: "Location",
  storyboard: "Storyboard", still: "Storyboard", generated: "Composite", sketch: "Sketch", upload: "File",
};

export function placeMentions(beat: MentionBeat, roster: RosterEntry[], dropped: Set<string>): string {
  const spots: { e: RosterEntry; at: number; end: number }[] = [];
  for (const m of beat.mentions ?? []) {
    const e = roster.find((r) => r.handle === m.ref);
    if (!e || dropped.has(dropKey(beat.cutId, e.handle))) continue;
    if (spots.some((s) => s.e.group === e.group)) continue; // one chip per thing per beat: the first listed wins
    const phrase = m.phrase.trim();
    const at = findPhrase(beat.text, phrase);
    if (at < 0) continue;
    const end = at + phrase.length;
    if (spots.some((s) => at < s.end && end > s.at)) continue; // overlapping phrases: keep the first
    spots.push({ e, at, end });
  }
  let text = beat.text;
  for (const s of [...spots].sort((a, z) => z.end - a.end)) {
    const label = `${TYPE[s.e.source]}: ${s.e.displayName}`.replace(/[\]\n]/g, " ");
    text = `${text.slice(0, s.end)} @[${label}](${s.e.id})${text.slice(s.end)}`;
  }
  return text;
}

/** Stored chips removed, their phrase kept: what the writer is shown of an earlier plan. */
export function withoutChips(text: string): string {
  return text.replace(/ ?@\[[^\]]+\]\([^)]+\)/g, "");
}
