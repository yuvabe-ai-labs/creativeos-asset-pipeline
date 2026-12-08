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
    // A chip never sits inside a possessive: it goes after the 's.
    const bare = at + phrase.length;
    const end = bare + (/^['’]s(?![\p{L}\p{N}])/u.test(beat.text.slice(bare)) ? 2 : 0);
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

const lastWord = (t: string) =>
  (t.trim().split(/\s+/).pop() ?? "").toLowerCase().replace(/[^\p{L}\p{N}']+$/u, "").replace(/['’]s$/, "");

/**
 * Stored chips removed, for the writer to read. A chip that follows its own words goes (the words stay);
 * one standing alone as the noun is written as its name, so the sentence keeps its noun.
 */
export function withoutChips(text: string): string {
  return text.replace(/( ?)@\[([^\]]+)\]\([^)]+\)/g, (_m, space: string, label: string, offset: number) => {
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
