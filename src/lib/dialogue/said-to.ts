// D692 — what the script itself says about each line, read from its labels ("Rohan (to Kuber):",
// "Shloka (to camera):", "Meena (voice, off-screen):"), so the canvas keeps it. Pure.
import type { DialogueLine, LineCastMember } from "./lines";

/** One labelled line in a script shot's VO cell, as written. */
export type ScriptLineLabel = {
  speaker: string;
  /** "camera", a person's name, or null when the label does not say. */
  to: string | null;
  /** The label says it is heard and not seen ("voice, off-screen"). */
  offScreen: boolean;
  words: string;
};

// "Name (note):" at the start of the cell or after a sentence end. The note says who it is said to
// or that it is heard off-screen; any other note ("whispering") says neither.
// The name is one to four capitalised words, so the sentence before it is never taken for it.
const LABEL = /(?:^|(?<=[.!?…"”')\]]\s+))([A-Z][\p{L}\p{M}'’-]*(?:\s+[A-Z][\p{L}\p{M}'’-]*){0,3})\s*\(([^)]{1,60})\)\s*:\s*/gu;

/** Every labelled line in one VO cell, in order. A cell with no label gives []. */
export function scriptLineLabels(vo: string): ScriptLineLabel[] {
  const text = vo ?? "";
  const hits = [...text.matchAll(LABEL)];
  return hits.map((m, i) => {
    const raw = m[2].trim();
    const note = raw.toLowerCase();
    const start = m.index! + m[0].length;
    const end = i + 1 < hits.length ? hits[i + 1].index! : text.length;
    const to = raw.match(/^(?:said\s+)?to\s+(?:the\s+)?(.+)$/i)?.[1]?.trim() ?? null;
    return {
      speaker: m[1].trim(),
      to: to ? (/^camera$/i.test(to) ? "camera" : to) : null,
      offScreen: /\b(?:off[\s-]?screen|voice[\s-]?over|v\.?o\.?)\b/.test(note) && !to,
      words: text.slice(start, end).trim(),
    };
  });
}

const words = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const name = (s: string) => s.replace(/\([^)]*\)/g, " ").trim().replace(/\s+/g, " ").toLowerCase();

/**
 * Who each line is said to, as the script labels it: a cast id, "camera", or absent when the label
 * does not say or names nobody in the cast. Labels are matched to lines by their words, in order.
 */
export function scriptAddressees(
  lines: Pick<DialogueLine, "id" | "text">[],
  labels: ScriptLineLabel[],
  cast: LineCastMember[],
): Record<string, string> {
  const out: Record<string, string> = {};
  let from = 0;
  for (const line of lines) {
    const want = words(line.text);
    const at = labels.findIndex((l, i) => i >= from && words(l.words) === want);
    if (at < 0) continue;
    from = at + 1;
    const to = labels[at].to;
    if (!to) continue;
    if (to === "camera") { out[line.id] = "camera"; continue; }
    const hits = cast.filter((c) => [c.name, ...(c.aliases ?? [])].some((n) => name(n) === name(to)));
    if (hits.length === 1) out[line.id] = hits[0].id;
  }
  return out;
}
