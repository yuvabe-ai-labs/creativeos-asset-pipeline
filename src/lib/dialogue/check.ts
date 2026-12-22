// D686 §6 — the writer's placement of the lines, checked by code. Problems go back once, in the same
// retry as the mentions (D619); what is still wrong is fixed here, the same way every time, with a
// note for the operator. A plan is never saved with a line missing, repeated or impossible.
import type { PlacedLine } from "./types";
import type { DialogueLine, DialoguePerson } from "./lines";
import { LINE_LEAD_SECONDS } from "@/lib/scripts/copilot/speaking-length";

/** D648 — the note for a shot whose lines need longer than it is. `shotIndex` counts from 0. */
export function timingNote(shotIndex: number, need: number, seconds: number): string {
  return `Shot ${shotIndex + 1}'s lines need about ${Math.ceil(need)} s; the shot is ${seconds} s. Lengthen it or move a line.`;
}

/** Matches a note `timingNote` wrote, so it can be checked again after a line moves. */
export const TIMING_NOTE = /^Shot \d+'s lines need about \d+ s; the shot is [\d.]+ s\. Lengthen it or move a line\.$/;

export type SpeechProblem = { cutId: string | null; lineId: string; message: string };
export type SpeechBeat = { cutId: string; speech: PlacedLine[] };
export type SpeechArgs = {
  /** In cut order. */
  beats: SpeechBeat[];
  lines: DialogueLine[];
  people: DialoguePerson[];
  cuts: Array<{ id: string; seconds: number }>;
  /** Cast ids on screen in each cut, as the script says; null when it does not say. */
  onScreen: Record<string, string[] | null>;
};

const shotNo = (cuts: SpeechArgs["cuts"], cutId: string) => cuts.findIndex((c) => c.id === cutId) + 1;

/** Why a line cannot be seen said in this shot, or null when it can. */
function whyNotOnCamera(a: SpeechArgs, line: DialogueLine, cutId: string): string | null {
  if (line.narrator) return `${line.id} is a narrator line, so it is never on camera.`;
  const shown = a.onScreen[cutId];
  if (!line.castId || !a.people.some((p) => p.castId === line.castId)) {
    return `${line.id} is on camera, but ${line.speaker} has no picture in this clip.`;
  }
  if (shown && !shown.includes(line.castId)) {
    return `${line.id} is on camera, but ${line.speaker} is not on screen in shot ${shotNo(a.cuts, cutId)}.`;
  }
  return null;
}

/** Why a listener cannot listen to this line here, or null when they can. */
function whyNotListener(a: SpeechArgs, line: DialogueLine, cutId: string, who: string): string | null {
  const p = a.people.find((x) => x.handle === who);
  if (!p) return null; // the schema's enum makes this unreachable; nothing to say about it
  if (p.castId === line.castId) return `${line.id}'s speaker cannot also be its listener.`;
  const shown = a.onScreen[cutId];
  if (shown && !shown.includes(p.castId)) return `${p.name} listens to ${line.id} but is not on screen in shot ${shotNo(a.cuts, cutId)}.`;
  return null;
}

export function checkSpeech(a: SpeechArgs): SpeechProblem[] {
  const out: SpeechProblem[] = [];
  const index = new Map(a.lines.map((l, i) => [l.id, i]));
  const seen = new Set<string>();
  let last = -1;
  for (const beat of a.beats) {
    for (const s of beat.speech) {
      const i = index.get(s.lineId);
      if (i === undefined) continue;
      const line = a.lines[i];
      if (seen.has(s.lineId)) {
        out.push({ cutId: beat.cutId, lineId: s.lineId, message: `${s.lineId} is placed more than once.` });
        continue;
      }
      seen.add(s.lineId);
      if (i < last) {
        out.push({ cutId: beat.cutId, lineId: s.lineId, message: `${s.lineId} comes before ${a.lines[last].id} in the script, so it cannot be placed after it.` });
      } else {
        last = i;
      }
      if (s.onScreen) {
        const why = whyNotOnCamera(a, line, beat.cutId);
        if (why) out.push({ cutId: beat.cutId, lineId: s.lineId, message: why });
      }
      for (const l of s.listeners) {
        const why = whyNotListener(a, line, beat.cutId, l.who);
        if (why) out.push({ cutId: beat.cutId, lineId: s.lineId, message: why });
      }
    }
  }
  for (const l of a.lines) {
    if (!seen.has(l.id)) out.push({ cutId: null, lineId: l.id, message: `${l.id} is not placed in any shot.` });
  }
  return out;
}

/** The problems as one message for the writer's retry, by shot number. */
export function speechRetryFeedback(problems: SpeechProblem[], cutOrder: string[]): string {
  const where = (p: SpeechProblem) => (p.cutId ? `Shot ${cutOrder.indexOf(p.cutId) + 1}: ` : "");
  return "Some lines are placed wrongly. Fix only these, keep everything else, and return the whole plan again:\n" +
    problems.map((p) => `- ${where(p)}${p.message}`).join("\n");
}

const heardEntry = (lineId: string): PlacedLine => ({ lineId, to: "nobody", onScreen: false, delivery: "", gesture: "", listeners: [], runsInto: null });

/**
 * The placement made right: every line once, in script order, possible where it is, with timing.
 * Lines placed out of order move forward to the shot of the line before them; a missing line is heard
 * off-screen right after the line before it; an impossible on-camera line is heard off-screen.
 */
export function fixSpeech(a: SpeechArgs): { beats: SpeechBeat[]; notes: string[] } {
  const notes: string[] = [];
  const index = new Map(a.lines.map((l, i) => [l.id, i]));
  // Each line's first placement: which beat, and the entry.
  const at = new Map<string, { beat: number; entry: PlacedLine }>();
  a.beats.forEach((b, bi) => {
    for (const s of b.speech) {
      if (index.has(s.lineId) && !at.has(s.lineId)) at.set(s.lineId, { beat: bi, entry: { ...s, runsInto: null } });
    }
  });
  // Script order across shots: a line is never in an earlier shot than the line before it.
  const beats: SpeechBeat[] = a.beats.map((b) => ({ cutId: b.cutId, speech: [] }));
  let floor = 0;
  for (const line of a.lines) {
    const placed = at.get(line.id);
    if (!placed) {
      const beat = beats[floor] ?? beats[0];
      if (!beat) continue;
      beat.speech.push(heardEntry(line.id));
      notes.push(`${line.id} was not placed by the writer: it is said off-screen in shot ${shotNo(a.cuts, beat.cutId)}. Check it.`);
      continue;
    }
    const target = Math.max(placed.beat, floor);
    if (target !== placed.beat) {
      notes.push(`${line.id} was placed after a later line: it is moved to shot ${shotNo(a.cuts, beats[target].cutId)}.`);
    }
    beats[target].speech.push(placed.entry);
    floor = target;
  }
  // Each entry made possible where it now is.
  for (const beat of beats) {
    beat.speech = beat.speech.map((s) => {
      const line = a.lines[index.get(s.lineId)!];
      let next = s;
      if (s.onScreen) {
        const why = whyNotOnCamera(a, line, beat.cutId);
        if (why) {
          next = { ...next, onScreen: false };
          notes.push(line.narrator ? `${line.id} is a narrator line, so it is said off-screen.` : `${why.replace(/^.*?, but /, "").replace(/\.$/, "")}, so ${line.id} is said off-screen.`.replace(/^./, (c) => c.toUpperCase()));
        }
      }
      const listeners = next.listeners.filter((l) => !whyNotListener(a, line, beat.cutId, l.who));
      const speaker = a.people.find((p) => p.castId === line.castId);
      // D691 — who the script says the line is said to wins over the writer's choice.
      const scripted = line.to === "camera" ? "camera" : a.people.find((p) => p.castId === line.to && p.castId !== line.castId)?.handle;
      const chosen = next.onScreen && scripted ? scripted : next.to;
      const to = speaker && chosen === speaker.handle ? "nobody" : chosen;
      return { ...next, listeners, to };
    });
  }
  // D648 — timing per shot: lines that overrun their shot go on into the next one when it is free
  // and long enough; otherwise the operator is told how long they need.
  beats.forEach((beat, i) => {
    const cut = a.cuts.find((c) => c.id === beat.cutId);
    if (!cut || beat.speech.length === 0) return;
    // The words, plus the start and finish once per shot (D625's lead).
    const need = beat.speech.reduce((n, s) => n + (a.lines[index.get(s.lineId)!]?.seconds ?? 0), 0) + LINE_LEAD_SECONDS;
    if (need <= cut.seconds) return;
    const next = beats[i + 1];
    const nextCut = next ? a.cuts.find((c) => c.id === next.cutId) : undefined;
    const lastAt = beat.speech.length - 1;
    if (next && nextCut && next.speech.length === 0 && need <= cut.seconds + nextCut.seconds) {
      beat.speech[lastAt] = { ...beat.speech[lastAt], runsInto: nextCut.id };
    } else {
      notes.push(timingNote(i, need, cut.seconds));
    }
  });
  return { beats, notes };
}
