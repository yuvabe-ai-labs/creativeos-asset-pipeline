import type { RawConceptDraft } from "@/prompts/template-concept-draft";
import { LIMITS, type ConceptBeat, type ConceptForm, type VideoMeasure } from "../schema";

// D658, D661, D677 — the model's reading of a video, made safe to put in the concept form: every
// beat on a cut the app measured, and everything inside the form's limits.

export type ConceptDraft = Pick<ConceptForm, "name" | "idea" | "cameraStory" | "feel" | "lengthSeconds" | "onScreen" | "sound" | "beats" | "leftOut"> & {
  /** Each different place the video is filmed in. */
  places: string[];
  /** What the app measured, or null when it couldn't and the times are the model's own. */
  measured: { lengthSeconds: number; shots: number } | null;
  /** How many shots the video has beyond what a concept holds, and so were left out. */
  leftOutShots: number;
};

const tidy = (s: string, max: number) => s.trim().slice(0, max);
const seconds = (n: number) => Math.min(LIMITS.maxSeconds, Math.max(LIMITS.minSeconds, Math.round(n)));
const oneDecimal = (n: number) => Math.round(n * 10) / 10;
/** Trimmed, capped, no blanks, and no repeats ignoring case. */
const unique = (items: readonly string[], max: number) => {
  const seen = new Set<string>();
  return items.map((s) => tidy(s, max)).filter((s) => s && !seen.has(s.toLowerCase()) && seen.add(s.toLowerCase()));
};

/** A concept holds LIMITS.beats shots. A video with more keeps its first and its last (D752: the ending is
 *  never the one cut), and loses a repeated shot from the middle: one whose label a neighbour shares,
 *  the shortest of them; when no label repeats, the shortest middle shot. On a tie, the later one. */
function withinLimit(beats: ConceptBeat[], lengthSeconds: number): ConceptBeat[] {
  const kept = [...beats];
  while (kept.length > LIMITS.beats) {
    const middle = kept.map((_, i) => i).slice(1, -1);
    const repeated = middle.filter((i) => kept[i].label === kept[i - 1].label || kept[i].label === kept[i + 1].label);
    const runs = (i: number) => (kept[i + 1]?.at ?? lengthSeconds) - (kept[i].at ?? 0);
    const out = (repeated.length ? repeated : middle).reduce((best, i) => (runs(i) <= runs(best) ? i : best));
    kept.splice(out, 1);
  }
  return kept;
}

export function cleanConceptDraft(raw: RawConceptDraft, measured: VideoMeasure | null): ConceptDraft {
  const starts = measured ? [0, ...measured.cuts] : null;
  let beats: ConceptBeat[] = raw.beats.map((b) => ({
    label: b.label,
    at: starts
      ? starts.reduce((best, s) => (Math.abs(s - b.startSeconds) < Math.abs(best - b.startSeconds) ? s : best), 0)
      : Math.min(LIMITS.maxSeconds, Math.max(0, oneDecimal(b.startSeconds))),
    job: tidy(b.job, LIMITS.job),
    happens: tidy(b.happens, LIMITS.happens),
    begins: tidy(b.begins, LIMITS.cell), camera: tidy(b.camera, LIMITS.cell), light: tidy(b.light, LIMITS.cell),
    framing: tidy(b.framing, LIMITS.cell), movement: tidy(b.movement, LIMITS.cell), product: tidy(b.product, LIMITS.cell),
    sample: tidy(b.sample, LIMITS.cell),
  }));
  if (starts) {
    // One beat per shot: in order of start, and a later beat on the same start is dropped.
    const seen = new Set<number>();
    beats = [...beats].sort((a, b) => a.at! - b.at!).filter((b) => !seen.has(b.at!) && seen.add(b.at!));
  }

  const lengthSeconds = seconds(measured ? measured.lengthSeconds : raw.lengthSeconds);
  const kept = withinLimit(beats, lengthSeconds);
  return {
    name: tidy(raw.name, LIMITS.conceptName),
    idea: tidy(raw.idea, LIMITS.idea),
    cameraStory: tidy(raw.cameraStory, LIMITS.cameraStory),
    feel: tidy(raw.feel, LIMITS.feel),
    lengthSeconds,
    onScreen: raw.onScreen,
    sound: raw.sound,
    beats: kept,
    leftOut: unique(raw.leftOut, LIMITS.leftOutItem).slice(0, LIMITS.leftOut),
    places: unique(raw.places, LIMITS.leftOutItem),
    measured: measured ? { lengthSeconds, shots: measured.cuts.length + 1 } : null,
    leftOutShots: beats.length - kept.length,
  };
}
