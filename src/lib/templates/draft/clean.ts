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

/** Which shot a video with too many loses. Never its first or its last (D752: the ending is never the
 *  one cut). It is the middle shot of the longest run of shots with one label: the most repeated thing
 *  in the reel (five steps of applying, say), so the least is lost. Of a run's two middle shots it is
 *  the earlier, so a pair just before the ending never loses the shot beside the ending. When no label repeats, the shortest
 *  shot, and of equally short ones the nearest the middle, so the shots beside the opening and the
 *  ending stay. */
function shotToLeaveOut(beats: readonly ConceptBeat[], lengthSeconds: number): number {
  const last = beats.length - 1;
  let run: { from: number; to: number } | null = null;
  for (let from = 1; from < last; ) {
    let to = from;
    while (to + 1 < last && beats[to + 1].label === beats[from].label) to += 1;
    if (to > from && (!run || to - from > run.to - run.from)) run = { from, to };
    from = to + 1;
  }
  if (run) return run.from + Math.floor((run.to - run.from) / 2);
  const runs = (i: number) => oneDecimal((beats[i + 1].at ?? lengthSeconds) - (beats[i].at ?? 0));
  const fromCentre = (i: number) => Math.abs(i - last / 2);
  return beats.map((_, i) => i).slice(1, -1)
    .reduce((best, i) => (runs(i) < runs(best) || (runs(i) === runs(best) && fromCentre(i) < fromCentre(best)) ? i : best));
}

/** A concept holds LIMITS.beats shots: a video with more loses one at a time until it fits. */
function withinLimit(beats: ConceptBeat[], lengthSeconds: number): ConceptBeat[] {
  const kept = [...beats];
  while (kept.length > LIMITS.beats) kept.splice(shotToLeaveOut(kept, lengthSeconds), 1);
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
