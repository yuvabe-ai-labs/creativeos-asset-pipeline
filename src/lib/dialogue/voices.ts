// D688 — which speakers' own voices go to Seedance 2.5, and how the prompt binds them. Pure.
import type { PlacedLine, StoredLine } from "./types";

/** Seedance 2.5 takes at most 10 audio references, 30 s of audio in all (BytePlus prompt guide). */
export const SEEDANCE_MAX_AUDIO = 10;
export const SEEDANCE_AUDIO_SECONDS = 30;

type Beat = { speech?: PlacedLine[]; people?: string[] | null };

/**
 * The cast ids whose voice is sent, in the order of their first line. A line heard over a shot with
 * people in it (a silent shot) never gets one: the voice would be tied to someone on screen.
 */
export function voiceSpeakers(plan: { beats: Beat[]; lines?: StoredLine[] }): string[] {
  const order: string[] = [];
  for (const beat of plan.beats) {
    const speech = beat.speech ?? [];
    const someoneVisible = beat.people == null || beat.people.length > 0;
    const silent = someoneVisible && !speech.some((s) => s.onScreen);
    if (silent) continue;
    for (const s of speech) {
      const line = plan.lines?.find((l) => l.id === s.lineId);
      if (!line?.castId || order.includes(line.castId)) continue;
      // Off-screen in a shot where the speaker is visible: said by an unseen voice, so no reference.
      if (!s.onScreen && (beat.people == null || beat.people.includes(line.castId))) continue;
      order.push(line.castId);
    }
  }
  return order;
}

/**
 * The references that fit, numbered in order: at most SEEDANCE_MAX_AUDIO, and SEEDANCE_AUDIO_SECONDS
 * in all. A speaker whose reference does not fit is described in words instead.
 */
export function fitVoices<T extends { castId: string; seconds: number }>(refs: T[]): T[] {
  const out: T[] = [];
  let seconds = 0;
  for (const r of refs) {
    if (out.length >= SEEDANCE_MAX_AUDIO) break;
    if (seconds + r.seconds > SEEDANCE_AUDIO_SECONDS) continue;
    seconds += r.seconds;
    out.push(r);
  }
  return out;
}

/** What the request adds to bind each reference to its speaker. */
export function speakerVoicesText(names: string[]): string {
  return "Reference only the voice timbre in each audio, not its music or sound effects. " +
    names.map((n, i) => `@Audio ${i + 1} is ${n}'s voice.`).join(" ");
}
