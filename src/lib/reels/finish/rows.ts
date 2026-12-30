import type { ReelFinishListRow, ReelFinishRow } from "@/lib/db/types";
import { FINISH_FAILED, FINISH_STEP_KEYS, FINISH_STUCK_MS } from "../constants";
import type { ClipFinish, FinishFault, FinishNote, FinishStep, FinishStatus, HeardWord } from "../schema";

// A clip's finish as the board reads it (D730). Read loosely: a wrong shape becomes empty, never a crash.

type Loose = Record<string, unknown>;
const isObj = (v: unknown): v is Loose => !!v && typeof v === "object" && !Array.isArray(v);
const isStepKey = (v: unknown): v is FinishStep["key"] => (FINISH_STEP_KEYS as readonly unknown[]).includes(v);

export function readFinishSteps(steps: unknown): FinishStep[] {
  if (!Array.isArray(steps)) return [];
  return steps.flatMap((s) => (isObj(s) && isStepKey(s.key) ? [{ key: s.key, result: typeof s.result === "string" ? s.result : null }] : []));
}

const FAULT_KEYS: readonly unknown[] = ["not-in-script", "past-the-end"] satisfies FinishFault["key"][];
const NOTE_KEYS: readonly unknown[] = ["too-brief"] satisfies FinishNote["key"][];
function readFound<T extends { key: string; text: string }>(list: unknown, keys: readonly unknown[]): T[] {
  if (!Array.isArray(list)) return [];
  return list.flatMap((f) => (isObj(f) && keys.includes(f.key) && typeof f.text === "string" ? [{ key: f.key, text: f.text } as T] : []));
}
/** What the check found (D732): faults stop a reel, notes are let through. */
export const readFinishFaults = (faults: unknown) => readFound<FinishFault>(faults, FAULT_KEYS);
export const readFinishNotes = (notes: unknown) => readFound<FinishNote>(notes, NOTE_KEYS);

/** The heard words kept on a finish. Null when the clip has not been listened to. */
export function readHeardWords(words: unknown): HeardWord[] | null {
  if (!Array.isArray(words)) return null;
  return words.flatMap((w) =>
    isObj(w) && typeof w.text === "string" && typeof w.start === "number" && typeof w.end === "number" ? [{ text: w.text, start: w.start, end: w.end }] : []);
}

/** A reel's finish settings (D732). Only captions off is read so far. */
export function readFinishSettings(settings: unknown): { captionsOff: boolean } {
  return { captionsOff: isObj(settings) && settings.captions === "off" };
}

/** A finish left working past FINISH_STUCK_MS has stopped without a word: it reads as failed, so Try again shows. */
export function finishStatusNow(row: Pick<ReelFinishRow, "status" | "updated_at">, now: number): FinishStatus {
  return row.status === "working" && now - Date.parse(row.updated_at) > FINISH_STUCK_MS ? "failed" : row.status;
}

export function toClipFinish(row: ReelFinishListRow | undefined, now: number): ClipFinish | null {
  if (!row) return null;
  const status = finishStatusNow(row, now);
  return {
    status,
    url: status === "done" ? row.output : null,
    steps: readFinishSteps(row.steps),
    error: status === "failed" ? row.error ?? FINISH_FAILED : null,
    // A finish from before `as_made` (0131): done with no file could only mean no voice.
    noVoice: status === "done" && row.output === null && row.as_made !== "captions-off",
    captionsOff: status === "done" && row.as_made === "captions-off",
    faults: readFinishFaults(row.faults),
    notes: readFinishNotes(row.notes),
    kept: row.kept === true,
  };
}
