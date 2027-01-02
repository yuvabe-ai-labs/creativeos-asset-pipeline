import { ReferenceRefusedError } from "@/lib/generations/task-failure";
import { CLIP_PROMPT_RESULT } from "../constants";
import type { ClipRewriteRecord, ClipSheetRecord } from "../schema";
import { readClipSteps } from "./rows";

// D745 — Seedance can refuse the storyboard sheet when the job is submitted, before anything is made
// or billed. The clip is then sent once more without it (trigger/video-generate.ts), and the run
// must say what was really sent.

/** Whether a failed send goes once more without the sheet: only a refusal at creation, which made and
 *  billed nothing, of the first picture, and only when there is a clip without it to send. */
export function sendsWithoutSheet(error: unknown, withoutFirst: { prompt: string; referenceUrls: string[] } | undefined): boolean {
  return !!withoutFirst && error instanceof ReferenceRefusedError && error.positions.includes(1);
}

/** What the run keeps when its clip is sent again without the sheet. */
export function inputsWithoutSheet(
  inputs: Record<string, unknown>,
  fallback: { prompt: string; referenceUrls: string[] },
): Record<string, unknown> {
  const sheet: ClipSheetRecord = { sent: false, miss: "refused" };
  const kept = { ...inputs, prompt: fallback.prompt, referenceUrls: fallback.referenceUrls, sheet };
  if (!inputs.rewrite) return kept;
  // The rewrite was written for the sheet, so it is not what goes now: the app's own prompt is.
  const rewrite: ClipRewriteRecord = { ...(inputs.rewrite as ClipRewriteRecord), outcome: "refused", reason: "storyboard-refused" };
  const steps = readClipSteps(inputs).map((s) => (s.key === "prompt" ? { ...s, result: CLIP_PROMPT_RESULT.own } : s));
  return { ...kept, steps, rewrite };
}
