import "server-only";
import type { RecordFor } from "@/lib/generations/record-for";
import { generateStructured } from "@/lib/image-analysis/gemini";
import { REEL_TRANSITIONS_SYSTEM, rawTransitionsSchema, reelTransitionsPrompt, transitionsUser } from "@/prompts/reel-transitions";
import { cleanTransitions } from "../../../../public/reel-finish/transitions.mjs";
import type { ShotText, TransitionKind } from "../schema";

// Asking a model which transitions suit each cut (D739): one request a clip, text only. The model
// only suggests: the answer goes through cleanTransitions before it is kept or used. Its cost is
// recorded for `recordFor` and charged to nobody.

/** A request that has not answered by now has failed; the run ends in plain cuts and says so. */
export const TRANSITIONS_TIMEOUT_MS = 30_000;

/** `work`, or a rejection once `ms` have passed. */
function within<T>(work: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`no answer in ${ms} ms`)), ms);
    work.then(resolve, reject).finally(() => clearTimeout(timer));
  });
}

/** The transitions that suit each cut (best first) and the cuts by importance (indexes from 0).
 *  Throws when the request fails or does not answer in time. Called only when the clip has one cut
 *  fewer than it has shots, so cut `i` is between shot `i + 1` and shot `i + 2`. */
export async function rankTransitions(
  args: { shots: ShotText[]; cuts: number[]; product: string; recordFor?: RecordFor },
  deps: { ask?: typeof generateStructured; timeoutMs?: number } = {},
): Promise<{ ranked: TransitionKind[][]; order: number[] }> {
  const ask = deps.ask ?? generateStructured;
  const raw = await within(ask({
    model: reelTransitionsPrompt.model, system: REEL_TRANSITIONS_SYSTEM, schema: rawTransitionsSchema, recordFor: args.recordFor,
    parts: [{ text: transitionsUser(args) }],
  }), deps.timeoutMs ?? TRANSITIONS_TIMEOUT_MS) as { cuts?: unknown; order?: unknown } | null;
  const entries = Array.isArray(raw?.cuts) ? raw.cuts : [];
  const numbers = Array.isArray(raw?.order) ? raw.order : [];
  const cleaned = cleanTransitions({
    cuts: args.cuts, shots: args.shots.length,
    ranked: args.cuts.map((_, i) => (entries[i] as { suits?: unknown } | undefined)?.suits ?? []),
    order: numbers.map((n) => (typeof n === "number" ? n - 1 : -1)),
  });
  return { ranked: cleaned?.ranked ?? args.cuts.map(() => []), order: cleaned?.order ?? args.cuts.map((_, i) => i) };
}
