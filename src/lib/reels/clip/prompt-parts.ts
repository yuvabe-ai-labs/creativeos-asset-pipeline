import { SHOT_LABELS } from "./prompt";

// A clip's prompt, split for reading (D736). Pure. It only cuts the words that were sent into
// lines and labelled rows: no word is added, dropped or reordered, so what is read is what was sent.
// A line it cannot place stays a plain line.

export type PromptRow = { label: string; text: string };
export type PromptPart =
  | { kind: "text"; text: string }
  /** One shot: when it runs, what opens it, then its labelled rows in the order written. */
  | { kind: "shot"; time: string; opening: string; rows: PromptRow[] };

// The two ways clipPrompt writes a shot line (prompt.ts).
const TIMECODE = /^(\d+)-(\d+)s: (.*)$/;
const NUMBERED = /^Shot (\d+) \[(\d+)–(\d+) s\] (.*)$/;
const LABEL = new RegExp(`(?:^| )(${SHOT_LABELS.join("|")}): `, "g");
// The spoken line closes a shot: `<who> says: "<line>"`.
const SAYS = /^(.*?[.!?"”] |)([^.!?"”:]+) says: (".*")$/;

const at = (m: RegExpMatchArray) => m.index ?? 0;

function shotRows(words: string): { opening: string; rows: PromptRow[] } {
  const marks = [...words.matchAll(LABEL)];
  const cut = (text: string): { text: string; said: PromptRow | null } => {
    const m = SAYS.exec(text);
    return m ? { text: m[1].trim(), said: { label: `${m[2]} says`, text: m[3] } } : { text, said: null };
  };
  const rows: PromptRow[] = [];
  const opening = cut(marks.length ? words.slice(0, at(marks[0])) : words);
  let said = opening.said;
  marks.forEach((m, i) => {
    const from = at(m) + m[0].length;
    const raw = words.slice(from, i + 1 < marks.length ? at(marks[i + 1]) : undefined);
    const last = i === marks.length - 1 ? cut(raw) : { text: raw, said: null };
    rows.push({ label: m[1], text: last.text.trim() });
    said = last.said ?? said;
  });
  if (said) rows.push(said);
  return { opening: opening.text.trim(), rows };
}

export function readPromptParts(prompt: string): PromptPart[] {
  return prompt.split("\n").map((l) => l.trim()).filter(Boolean).map((line): PromptPart => {
    const t = TIMECODE.exec(line);
    if (t) return { kind: "shot", time: `${t[1]}–${t[2]} s`, ...shotRows(t[3]) };
    const n = NUMBERED.exec(line);
    if (n) return { kind: "shot", time: `Shot ${n[1]} · ${n[2]}–${n[3]} s`, ...shotRows(n[4]) };
    return { kind: "text", text: line };
  });
}
