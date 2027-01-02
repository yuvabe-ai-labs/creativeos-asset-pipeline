import type { ReelFinishListRow, ReelFinishRow } from "@/lib/db/types";
import { CAPTION_STYLES, DEFAULT_CAPTION_STYLE, DEFAULT_END_CARD, DEFAULT_TRANSITIONS, END_CARDS, TRANSITIONS, FINISH_FAILED, FINISH_STEP_KEYS, FINISH_STUCK_MS } from "../constants";
import { cleanLook } from "../../../../public/reel-finish/place.mjs";
import { cleanTransitions } from "../../../../public/reel-finish/transitions.mjs";
import type { CaptionStyle, ClipFinish, ClipLook, ClipTransitions, EndCardKind, EndMade, EndWords, FinishFault, FinishNote, FinishSettings, FinishStep, FinishStatus, HeardWord } from "../schema";

// A clip's finish as the board reads it (D730). Read loosely: a wrong shape becomes empty, never a crash.

type Loose = Record<string, unknown>;
const isObj = (v: unknown): v is Loose => !!v && typeof v === "object" && !Array.isArray(v);
const isStepKey = (v: unknown): v is FinishStep["key"] => (FINISH_STEP_KEYS as readonly unknown[]).includes(v);

export function readFinishSteps(steps: unknown): FinishStep[] {
  if (!Array.isArray(steps)) return [];
  return steps.flatMap((s) => (isObj(s) && isStepKey(s.key) ? [{ key: s.key, result: typeof s.result === "string" ? s.result : null }] : []));
}

const FAULT_KEYS: readonly unknown[] = ["not-in-script"] satisfies FinishFault["key"][];
const NOTE_KEYS: readonly unknown[] = ["too-brief", "taken-out", "too-wide", "no-place", "transitions", "no-voice", "end-card"] satisfies FinishNote["key"][];
function readFound<T extends { key: string; text: string }>(list: unknown, keys: readonly unknown[]): T[] {
  if (!Array.isArray(list)) return [];
  return list.flatMap((f) => (isObj(f) && keys.includes(f.key) && typeof f.text === "string" ? [{ key: f.key, text: f.text } as T] : []));
}
/** What the check found (D732): faults are offered to be taken out, notes are only said. */
export const readFinishFaults = (faults: unknown) => readFound<FinishFault>(faults, FAULT_KEYS);
export const readFinishNotes = (notes: unknown) => readFound<FinishNote>(notes, NOTE_KEYS);

const isStyle = (v: unknown): v is CaptionStyle => (CAPTION_STYLES as readonly unknown[]).includes(v);
const isEndCard = (v: unknown): v is EndCardKind => (END_CARDS as readonly unknown[]).includes(v);
/** A reel's finish settings, or what a finish was made with (0132). Anything unknown becomes the default. */
export function readFinishSettings(value: unknown): FinishSettings {
  const kept = isObj(value) && Array.isArray(value.transitions) ? value.transitions : null;
  return {
    captionStyle: isObj(value) && isStyle(value.captionStyle) ? value.captionStyle : DEFAULT_CAPTION_STYLE,
    // Each valid kind once, in tile order; an empty list is a choice (every tile off), not a missing value.
    transitions: kept ? TRANSITIONS.filter((kind) => kept.includes(kind)) : [...DEFAULT_TRANSITIONS],
    endCard: isObj(value) && isEndCard(value.endCard) ? value.endCard : DEFAULT_END_CARD,
    useName: isObj(value) && value.useName === true,
  };
}

const word = (v: unknown): string => (typeof v === "string" ? v.trim() : "");
/** The end card's words as kept (0135). Null when none were written. */
export function readEndWords(value: unknown): EndWords | null {
  return isObj(value) ? { line: word(value.line), button: word(value.button), where: word(value.where) } : null;
}

/** What a finish's end card was made with, from its `made_with`. Null when it was made before end cards,
 *  or what is kept cannot be read. */
export function readEndMade(madeWith: unknown): EndMade | null {
  const end = isObj(madeWith) && isObj(madeWith.end) ? madeWith.end : null;
  if (!end) return null;
  if (end.state === "waiting" || end.state === "no-words" || end.state === "off" || end.state === "failed") return { state: end.state };
  const words = readEndWords(end.words);
  return end.state === "made" && words && (end.mark === "logo" || end.mark === "name") ? { state: "made", words, mark: end.mark, ...(end.unusable === true ? { unusable: true as const } : {}) } : null;
}

/** A clip's kept ranking of words to stress, as word indexes. Null when it has not been ranked. */
export function readStressed(value: unknown): number[] | null {
  return Array.isArray(value) ? value.filter((i): i is number => Number.isInteger(i) && i >= 0) : null;
}

/** The clip's cuts and a model's ranking, cleaned; null when the cuts were not measured (migration 0134). */
export function readClipTransitions(value: unknown): ClipTransitions | null {
  return cleanTransitions(value);
}

/** What was found in a clip, as kept on its finish (D738). Null when the clip has not been looked at.
 *  Read through the cleaning every time: no box reaches the page or the placing without it. */
export function readLook(value: unknown): ClipLook | null {
  return isObj(value) ? cleanLook(value) : null;
}

/** The heard words kept on a finish. Null when the clip has not been listened to. */
export function readHeardWords(words: unknown): HeardWord[] | null {
  if (!Array.isArray(words)) return null;
  return words.flatMap((w) =>
    isObj(w) && typeof w.text === "string" && typeof w.start === "number" && typeof w.end === "number" ? [{ text: w.text, start: w.start, end: w.end }] : []);
}

/** A finish left working past FINISH_STUCK_MS has stopped without a word: it reads as failed, so Try again shows.
 *  Unless it was a finished reel being made again (D734): what it had is still on the row (its file, or
 *  what it was made with when captions were off), so it reads as finished, as it was. */
export function finishStatusNow(row: Pick<ReelFinishRow, "status" | "updated_at"> & Partial<Pick<ReelFinishRow, "output" | "made_with">>, now: number): FinishStatus {
  if (row.status !== "working" || now - Date.parse(row.updated_at) <= FINISH_STUCK_MS) return row.status;
  return row.output != null || row.made_with != null ? "done" : "failed";
}

export function toClipFinish(row: ReelFinishListRow | undefined, now: number): ClipFinish | null {
  if (!row) return null;
  const status = finishStatusNow(row, now);
  const madeWith = row.made_with == null ? null : readFinishSettings(row.made_with);
  return {
    status,
    url: status === "done" ? row.output : null,
    steps: readFinishSteps(row.steps),
    // On a finished reel: the line a Finish again that could not be made leaves (FINISH_AGAIN_FAILED).
    error: status === "failed" ? row.error ?? FINISH_FAILED : status === "done" && row.status === "done" ? row.error : null,
    // Done with no file: no voice was heard, unless the reel was finished with captions off.
    noVoice: status === "done" && row.output === null && madeWith?.captionStyle !== "none",
    faults: status === "done" ? readFinishFaults(row.faults) : [],
    notes: status === "done" ? readFinishNotes(row.notes) : [],
    madeWith,
    end: status === "done" ? readEndMade(row.made_with) : null,
    owesTransitions: status === "done" && typeof row.first_cut === "number" && row.first_ranked == null,
  };
}
