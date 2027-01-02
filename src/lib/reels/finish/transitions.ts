import "server-only";
import type { RecordFor } from "@/lib/generations/record-for";
import { generateStructured } from "@/lib/image-analysis/gemini";
import { REEL_TRANSITIONS_SYSTEM, rawTransitionsSchema, reelTransitionsPrompt, transitionsUser } from "@/prompts/reel-transitions";
import { KINDS, cleanTransitions } from "../../../../public/reel-finish/transitions.mjs";
import type { ShotText, TransitionKind } from "../schema";
import { within } from "./within";

// Asking a model which transitions suit each cut (D739): one request a clip, text only. The model
// only suggests: the answer goes through cleanTransitions before it is kept or used. Its cost is
// recorded for `recordFor` and charged to nobody.

/** A request that has not answered by now has failed; the run ends in plain cuts and says so. */
export const TRANSITIONS_TIMEOUT_MS = 30_000;

/** The transitions that suit each cut (best first) and the cuts by importance (indexes from 0), for
 *  every cut of the clip. Throws when the request fails or does not answer in time. The clip's cuts
 *  are taken as they are (D740): cut `i` is asked about as the change from shot `i + 1` to shot
 *  `i + 2`, for as many cuts as the script has shot changes. A cut past those is not asked about:
 *  every kind suits it, and it matters less than the cuts that were asked about. With no shot
 *  change in the script, nothing is asked. */
export async function rankTransitions(
  args: { shots: ShotText[]; cuts: number[]; product: string; recordFor?: RecordFor },
  deps: { ask?: typeof generateStructured; timeoutMs?: number } = {},
): Promise<{ ranked: TransitionKind[][]; order: number[] }> {
  const ask = deps.ask ?? generateStructured;
  const paired = args.cuts.slice(0, Math.max(args.shots.length - 1, 0));
  const extra = args.cuts.slice(paired.length);
  const all = (asked: { ranked: TransitionKind[][]; order: number[] }) => ({
    ranked: [...asked.ranked, ...extra.map(() => [...KINDS] as TransitionKind[])],
    order: [...asked.order, ...extra.map((_, i) => paired.length + i)],
  });
  if (paired.length === 0) return all({ ranked: [], order: [] });
  const raw = await within(ask({
    model: reelTransitionsPrompt.model, system: REEL_TRANSITIONS_SYSTEM, schema: rawTransitionsSchema, recordFor: args.recordFor,
    parts: [{ text: transitionsUser(args) }],
  }), deps.timeoutMs ?? TRANSITIONS_TIMEOUT_MS) as { cuts?: unknown; order?: unknown } | null;
  const entries = Array.isArray(raw?.cuts) ? raw.cuts : [];
  const numbers = Array.isArray(raw?.order) ? raw.order : [];
  const cleaned = cleanTransitions({
    cuts: paired, shots: args.shots.length,
    ranked: paired.map((_, i) => (entries[i] as { suits?: unknown } | undefined)?.suits ?? []),
    order: numbers.map((n) => (typeof n === "number" ? n - 1 : -1)),
  });
  return all({ ranked: cleaned?.ranked ?? paired.map(() => []), order: cleaned?.order ?? paired.map((_, i) => i) });
}
