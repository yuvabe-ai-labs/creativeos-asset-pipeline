import type { RawConceptDraft } from "@/prompts/template-concept-draft";
import { variableFields } from "../fields";
import { LIMITS, type ConceptBeat, type ConceptForm, type TemplateCategory, type VideoMeasure } from "../schema";

// D650, D653 — the model's reading of a video, made safe to put in the concept form: only the
// category's variables, every beat on a cut the app measured, and everything inside the form's limits.

export type ConceptDraft = Pick<ConceptForm, "name" | "idea" | "lengthSeconds" | "onScreen" | "sound" | "beats" | "variables"> & {
  /** Things the video turns on that the category has no variable for. */
  notCovered: string[];
  /** What the app measured, or null when it couldn't and the times are the model's own. */
  measured: { lengthSeconds: number; shots: number } | null;
};

const tidy = (s: string, max: number) => s.trim().slice(0, max);
const seconds = (n: number) => Math.min(LIMITS.maxSeconds, Math.max(LIMITS.minSeconds, Math.round(n)));
const oneDecimal = (n: number) => Math.round(n * 10) / 10;

export function cleanConceptDraft(raw: RawConceptDraft, category: Pick<TemplateCategory, "fields">, measured: VideoMeasure | null): ConceptDraft {
  const allowed = new Set(variableFields(category.fields).map((f) => f.key));
  const known = new Set(category.fields.map((f) => f.key));
  const notCovered = [...new Set(raw.notCovered.map((s) => tidy(s, LIMITS.example)).filter(Boolean))];

  const variables: ConceptForm["variables"] = [];
  for (const v of raw.variables) {
    if (allowed.has(v.key)) {
      if (!variables.some((x) => x.key === v.key)) variables.push({ key: v.key, example: tidy(v.example, LIMITS.example) });
    } else if (!known.has(v.key) && !notCovered.includes(v.key)) {
      notCovered.push(v.key); // a fixed detail's key is dropped without a note
    }
  }
  const used = new Set(variables.map((v) => v.key));

  const starts = measured ? [0, ...measured.cuts] : null;
  let beats: ConceptBeat[] = raw.beats.map((b) => ({
    label: b.label,
    shot: tidy(b.shot, LIMITS.shot),
    at: starts
      ? starts.reduce((best, s) => (Math.abs(s - b.startSeconds) < Math.abs(best - b.startSeconds) ? s : best), 0)
      : Math.min(LIMITS.maxSeconds, Math.max(0, oneDecimal(b.startSeconds))),
    variables: [...new Set(b.variables.filter((k) => used.has(k)))],
  }));
  if (starts) {
    // One beat per shot: in order of start, and a later beat on the same start is dropped.
    const seen = new Set<number>();
    beats = [...beats].sort((a, b) => a.at! - b.at!).filter((b) => !seen.has(b.at!) && seen.add(b.at!));
  }

  const lengthSeconds = seconds(measured ? measured.lengthSeconds : raw.lengthSeconds);
  return {
    name: tidy(raw.name, LIMITS.conceptName),
    idea: tidy(raw.idea, LIMITS.idea),
    lengthSeconds,
    onScreen: raw.onScreen,
    sound: raw.sound,
    beats: beats.slice(0, LIMITS.beats),
    variables,
    notCovered,
    measured: measured ? { lengthSeconds, shots: measured.cuts.length + 1 } : null,
  };
}
