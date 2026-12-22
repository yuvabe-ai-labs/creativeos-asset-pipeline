// D686 §8 — changing a placed line by hand: who it is said to, on camera or off-screen, its delivery,
// and which shot. Code changes the plan; the prompt is built again from it. No model call. Pure and
// browser-safe. D689 — its words and who says it too, in this plan only: the Multishot node's lines
// are not changed, and the line is marked `edited` so it is not reported as out of date with them.
import type { MultishotPlan } from "@/lib/nodes/multishot-plan";
import type { PlacedLine, StoredLine } from "./types";
import { TIMING_NOTE, timingNote } from "./check";
import { lineSeconds } from "./lines";
import { LINE_LEAD_SECONDS } from "@/lib/scripts/copilot/speaking-length";

/** One line placed in this shot, with what its pickers may offer. */
export type BeatLineRow = {
  lineId: string;
  speaker: string;
  /** The speaker's cast id, or NARRATOR for a voice nobody on screen speaks. */
  speakerValue: string;
  /** Who can say it: each person of the clip once, then the voiceover. */
  speakers: Array<{ value: string; label: string }>;
  narrator: boolean;
  text: string;
  to: string;
  onScreen: boolean;
  delivery: string;
  /** Who it can be said to: the camera, nobody, or a person of the clip by handle. */
  targets: Array<{ value: string; label: string }>;
  /** Whether it can be seen said in this shot (its speaker has a picture and is in it). */
  canBeOnCamera: boolean;
  /** The shots it may move to and keep the script's order, as `{ cutId, label }`. */
  shots: Array<{ cutId: string; label: string }>;
  cutId: string;
  /** The last line goes on over the next shot (worked out from the timing). */
  runsOn: boolean;
};

export type LineChoice = Partial<Pick<PlacedLine, "to" | "onScreen" | "delivery">>;

const beatOf = (plan: MultishotPlan, lineId: string) =>
  plan.beats.findIndex((b) => (b.speech ?? []).some((s) => s.lineId === lineId));

/** The person a line is said by, as the plan knows them; null for a narrator or someone not in it. */
function speakerOf(plan: MultishotPlan, lineId: string) {
  const line = plan.lines?.find((l) => l.id === lineId);
  if (!line || line.narrator || !line.castId) return null;
  return plan.people?.find((p) => p.castId === line.castId) ?? null;
}

/** Whether the line can be seen said in this shot: its speaker has a picture and is not kept out of it. */
export function canBeOnCamera(plan: MultishotPlan, lineId: string, cutId: string): boolean {
  const speaker = speakerOf(plan, lineId);
  const beat = plan.beats.find((b) => b.cutId === cutId);
  if (!speaker || !beat) return false;
  return beat.people == null || beat.people.includes(speaker.castId);
}

/** Who the line can be said to: the camera, nobody, or anyone in the clip but the speaker. */
export function lineTargets(plan: MultishotPlan, lineId: string): Array<{ value: string; label: string }> {
  const speaker = speakerOf(plan, lineId);
  return [
    { value: "camera", label: "The camera" },
    { value: "nobody", label: "Nobody in particular" },
    ...(plan.people ?? []).filter((p) => p.castId !== speaker?.castId).map((p) => ({ value: p.handle, label: p.name })),
  ];
}

/**
 * The shots a line may move to and keep the script's order: from the shot of the line before it to
 * the shot of the line after it.
 */
export function lineShots(plan: MultishotPlan, lineId: string): string[] {
  const order = (plan.lines ?? []).map((l) => l.id);
  const i = order.indexOf(lineId);
  if (i < 0) return [];
  const prev = i > 0 ? beatOf(plan, order[i - 1]) : -1;
  const next = i < order.length - 1 ? beatOf(plan, order[i + 1]) : -1;
  const from = Math.max(prev, 0);
  const to = next < 0 ? plan.beats.length - 1 : next;
  return plan.beats.slice(from, to + 1).map((b) => b.cutId);
}

/** The speaker picker's value for a voice nobody on screen speaks. */
export const NARRATOR = "narrator";
const UNLINKED = "unlinked";

/** Who can say a line: each person of the clip once, then the voiceover. */
export function lineSpeakers(plan: MultishotPlan): Array<{ value: string; label: string }> {
  return [
    ...(plan.people ?? []).map((p) => ({ value: p.castId, label: p.name })),
    { value: NARRATOR, label: "Voiceover, no one on screen" },
  ];
}

const withLine = (plan: MultishotPlan, lineId: string, change: (l: StoredLine) => StoredLine): MultishotPlan => ({
  ...plan,
  lines: (plan.lines ?? []).map((l) => (l.id === lineId ? { ...change(l), edited: true } : l)),
});

/** D689 — a line's words changed on the prompt node. Empty words are refused. */
export function setLineWords(plan: MultishotPlan, lineId: string, text: string): MultishotPlan {
  const words = text.trim();
  const line = plan.lines?.find((l) => l.id === lineId);
  if (!line || !words || words === line.text) return plan;
  return withLine(plan, lineId, (l) => ({ ...l, text: words }));
}

/**
 * D689 — who says a line changed on the prompt node: a person of the clip by cast id, or NARRATOR.
 * The placement follows: a voiceover, or a person the shot keeps out, is heard off-screen; a line
 * said to its new speaker is said to the camera; the new speaker no longer listens to their own line.
 */
export function setLineSpeaker(plan: MultishotPlan, lineId: string, speaker: string): MultishotPlan {
  const line = plan.lines?.find((l) => l.id === lineId);
  const narrator = speaker === NARRATOR;
  const person = narrator ? null : plan.people?.find((p) => p.castId === speaker);
  if (!line || (!narrator && !person)) return plan;
  if (narrator ? line.narrator : line.castId === speaker) return plan;
  const next = withLine(plan, lineId, (l) => ({
    ...l, castId: person?.castId ?? null, narrator, speaker: person?.name ?? NARRATOR, saidBy: person?.name ?? NARRATOR,
  }));
  const at = beatOf(next, lineId);
  if (at < 0) return next;
  const beat = next.beats[at];
  const speech = (beat.speech ?? []).map((s) => {
    if (s.lineId !== lineId) return s;
    return {
      ...s,
      onScreen: s.onScreen && !narrator && canBeOnCamera(next, lineId, beat.cutId),
      to: person && s.to === person.handle ? "camera" : s.to,
      listeners: person ? s.listeners.filter((x) => x.who !== person.handle) : s.listeners,
    };
  });
  return { ...next, beats: next.beats.map((b, i) => (i === at ? { ...b, speech } : b)) };
}

/** One line's choice changed. A line that cannot be on camera in its shot stays off-screen. */
export function setLineChoice(plan: MultishotPlan, lineId: string, choice: LineChoice): MultishotPlan {
  const at = beatOf(plan, lineId);
  if (at < 0) return plan;
  const beat = plan.beats[at];
  const speech = (beat.speech ?? []).map((s) => {
    if (s.lineId !== lineId) return s;
    // Only the choices given: an absent one keeps the line's own.
    const given = Object.fromEntries(Object.entries(choice).filter(([, v]) => v !== undefined));
    const next = { ...s, ...given };
    if (next.onScreen && !canBeOnCamera(plan, lineId, beat.cutId)) next.onScreen = false;
    return next;
  });
  return { ...plan, beats: plan.beats.map((b, i) => (i === at ? { ...b, speech } : b)) };
}

/**
 * A line moved to another shot, in script order there. A move outside `lineShots` is refused (the
 * plan comes back unchanged). Timing is the operator's now: no line runs on into a shot with lines,
 * and the moved line no longer runs on. A line moved where its speaker is not on screen is said
 * off-screen.
 */
export function moveLine(plan: MultishotPlan, lineId: string, cutId: string): MultishotPlan {
  const from = beatOf(plan, lineId);
  const to = plan.beats.findIndex((b) => b.cutId === cutId);
  if (from < 0 || to < 0 || from === to || !lineShots(plan, lineId).includes(cutId)) return plan;
  const entry = plan.beats[from].speech!.find((s) => s.lineId === lineId)!;
  const order = (plan.lines ?? []).map((l) => l.id);
  const moved: PlacedLine = {
    ...entry,
    runsInto: null,
    onScreen: entry.onScreen && canBeOnCamera(plan, lineId, cutId),
  };
  const beats = plan.beats.map((b, i) => {
    let speech = b.speech ?? [];
    if (i === from) speech = speech.filter((s) => s.lineId !== lineId);
    if (i === to) speech = [...speech, moved].sort((a, z) => order.indexOf(a.lineId) - order.indexOf(z.lineId));
    if (i !== from && i !== to) return b;
    return { ...b, speech };
  });
  // A shot that now has its own lines is not also run into from the shot before.
  return {
    ...plan,
    beats: beats.map((b) => ({
      ...b,
      ...(b.speech ? { speech: b.speech.map((s) => (s.runsInto && (beats.find((x) => x.cutId === s.runsInto)?.speech?.length ?? 0) > 0 ? { ...s, runsInto: null } : s)) } : {}),
    })),
  };
}

/** D686 §8 — the writer's timing notes checked again against the plan as it is now, after a line
 *  moved: a note the move answered goes, a shot that still does not fit is said again. The
 *  writer's other notes stay. `seconds` is each cut's length by id. */
export function retimeNotes(plan: MultishotPlan, seconds: Map<string, number>): MultishotPlan {
  const kept = (plan.writerNotes ?? []).filter((n) => !TIMING_NOTE.test(n));
  const lines = new Map((plan.lines ?? []).map((l) => [l.id, l]));
  const timing = plan.beats.flatMap((beat, i) => {
    const speech = beat.speech ?? [];
    const length = seconds.get(beat.cutId);
    if (speech.length === 0 || length === undefined) return [];
    const need = speech.reduce((n, s) => n + lineSeconds(lines.get(s.lineId)?.text ?? ""), 0) + LINE_LEAD_SECONDS;
    const runsInto = speech[speech.length - 1].runsInto;
    const room = length + (runsInto ? seconds.get(runsInto) ?? 0 : 0);
    return need <= room ? [] : [timingNote(i, need, length)];
  });
  const writerNotes = [...kept, ...timing];
  const same = writerNotes.length === (plan.writerNotes ?? []).length && writerNotes.every((n, i) => n === plan.writerNotes![i]);
  if (same) return plan;
  const next: MultishotPlan = { ...plan, writerNotes };
  if (writerNotes.length === 0) delete next.writerNotes;
  return next;
}

/** D686 §8 — each shot's placed lines with what their pickers offer, by cut id. Empty without lines. */
export function beatLineRows(plan: MultishotPlan | null): Map<string, BeatLineRow[]> {
  const out = new Map<string, BeatLineRow[]>();
  if (!plan?.lines?.length) return out;
  const shotLabel = new Map(plan.beats.map((b, i) => [b.cutId, `Shot ${i + 1}`]));
  for (const beat of plan.beats) {
    out.set(beat.cutId, (beat.speech ?? []).flatMap((s): BeatLineRow[] => {
      const line = plan.lines!.find((l) => l.id === s.lineId);
      if (!line) return [];
      return [{
        lineId: s.lineId, speaker: line.speaker, narrator: line.narrator, text: line.text,
        // A speaker the clip has no picture of stays shown as they are until another is picked.
        speakerValue: line.narrator ? NARRATOR : line.castId ?? UNLINKED,
        speakers: line.narrator || line.castId ? lineSpeakers(plan) : [{ value: UNLINKED, label: line.speaker }, ...lineSpeakers(plan)],
        to: s.to, onScreen: s.onScreen, delivery: s.delivery,
        targets: lineTargets(plan, s.lineId),
        canBeOnCamera: canBeOnCamera(plan, s.lineId, beat.cutId),
        shots: lineShots(plan, s.lineId).map((cutId) => ({ cutId, label: shotLabel.get(cutId) ?? cutId })),
        cutId: beat.cutId,
        runsOn: Boolean(s.runsInto),
      }];
    }));
  }
  return out;
}
