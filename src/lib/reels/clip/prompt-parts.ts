import { NOBODY_SPEAKS, SHOT_LABELS } from "./prompt";
import { HEADING_LINE, SHOT_LINE } from "./rewrite-check";

// A clip's prompt, split for reading (D736). Pure. It only cuts the words that were sent into
// lines and labelled rows: no word is added, dropped or reordered, so what is read is what was sent.
// A line it cannot place stays a plain line. It reads both ways a prompt has been written: a clip keeps
// the prompt it was made from, so one made before D743 is still in the older form.
// A prompt rewritten in Seedance's own form (D744) is a third way: headings in 【】, and each shot
// over several lines (its time and what happens, then its sound, then who speaks).

export type PromptRow = { label: string; text: string };
export type PromptPart =
  | { kind: "text"; text: string }
  /** A heading of a rewritten prompt, as written: 【Event Script】. */
  | { kind: "heading"; text: string }
  /** One shot: when it runs, what opens it, then its labelled rows in the order written. */
  | { kind: "shot"; time: string; opening: string; rows: PromptRow[] };

// The two ways clipPrompt writes a shot line (prompt.ts).
const TIMECODE = /^(\d+)-(\d+)s: (.*)$/;
const NUMBERED = /^Shot (\d+) \[(\d+)–(\d+) s\] (.*)$/;
const LABEL = new RegExp(`(?:^| )(${SHOT_LABELS.join("|")}): `, "g");
// The spoken line closes a shot: `<who> says: {<line>}`, or `<who> says: "<line>"` before D743. It
// follows a sentence, or a sound set in <>.
const SAYS = /^(.*?[.!?"”>] |)([^.!?"”:<>]+) says: (".*"|\{.*\})$/;
// A shot with no spoken line closes on these words instead. They were sent with no label, so their row has none.
const NOBODY = new RegExp(`^(.* |)(${NOBODY_SPEAKS.replace(".", "\\.")})$`);

const at = (m: RegExpMatchArray) => m.index ?? 0;

function shotRows(words: string): { opening: string; rows: PromptRow[] } {
  const marks = [...words.matchAll(LABEL)];
  const cut = (text: string): { text: string; said: PromptRow | null } => {
    const m = SAYS.exec(text);
    if (m) return { text: m[1].trim(), said: { label: `${m[2]} says`, text: m[3] } };
    const n = NOBODY.exec(text);
    return n ? { text: n[1].trim(), said: { label: "", text: n[2] } } : { text, said: null };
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

// A rewritten shot's time, and the marks around it, ahead of what happens in it.
const SHOT_OPENS = new RegExp(`${SHOT_LINE.source}[\\s:\\]*)]*`, "i");
// A rewritten shot headed by its number: `Shot 1 | 0–2s`.
const SHOT_NUMBER = /^\W{0,3}shot\s+(\d+)/i;
const SOUND_ROW = /^Sound:\s*(.*)$/;

/** A rewritten prompt (D744): a shot is its time line and every line under it, up to the next shot or heading. */
function readRewrittenParts(lines: string[]): PromptPart[] {
  const parts: PromptPart[] = [];
  let shot: Extract<PromptPart, { kind: "shot" }> | null = null;
  for (const line of lines) {
    const time = SHOT_LINE.exec(line);
    if (HEADING_LINE.test(line)) {
      shot = null;
      parts.push({ kind: "heading", text: line });
    } else if (time) {
      const numbered = SHOT_NUMBER.exec(line);
      const when = `${time[1]}–${time[2]} s`;
      shot = { kind: "shot", time: numbered ? `Shot ${numbered[1]} · ${when}` : when, opening: line.replace(SHOT_OPENS, "").trim(), rows: [] };
      parts.push(shot);
    } else if (shot) {
      const sound = SOUND_ROW.exec(line);
      shot.rows.push(sound ? { label: "Sound", text: sound[1] } : { label: "", text: line });
    } else {
      parts.push({ kind: "text", text: line });
    }
  }
  return parts;
}

export function readPromptParts(prompt: string): PromptPart[] {
  const lines = prompt.split("\n").map((l) => l.trim()).filter(Boolean);
  if (lines.some((l) => HEADING_LINE.test(l))) return readRewrittenParts(lines);
  return lines.map((line): PromptPart => {
    const t = TIMECODE.exec(line);
    if (t) return { kind: "shot", time: `${t[1]}–${t[2]} s`, ...shotRows(t[3]) };
    const n = NUMBERED.exec(line);
    if (n) return { kind: "shot", time: `Shot ${n[1]} · ${n[2]}–${n[3]} s`, ...shotRows(n[4]) };
    return { kind: "text", text: line };
  });
}
