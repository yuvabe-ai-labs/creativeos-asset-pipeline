import "server-only";
import type { RecordFor } from "@/lib/generations/record-for";
import { generateStructured } from "@/lib/image-analysis/gemini";
import { REEL_END_WORDS_SYSTEM, endWordsUser, rawEndWordsSchema, reelEndWordsPrompt } from "@/prompts/reel-end-words";
import { cleanEndWords } from "../../../../public/reel-finish/end.mjs";
import type { ShotText } from "../schema";
import { within } from "./within";

// Asking a model for the end card's line and button words (D740): one request, text only. The answer
// goes through cleanEndWords before it is kept or used. Its cost is recorded for `recordFor` and
// charged to nobody.

/** A request that has not answered by now has failed; the reel is finished without its end card. */
export const END_WORDS_TIMEOUT_MS = 30_000;

/** Asks for the line and the button's words. Throws when the request fails, does not answer in time,
 *  or answers words that cannot be used: one over its limit or empty. Never returns `where`. */
export async function writeEndWords(
  args: { shots: ShotText[]; product: string; where: string; recordFor?: RecordFor },
  deps: { ask?: typeof generateStructured; timeoutMs?: number } = {},
): Promise<{ line: string; button: string }> {
  const ask = deps.ask ?? generateStructured;
  const raw = await within(ask({
    model: reelEndWordsPrompt.model, system: REEL_END_WORDS_SYSTEM, schema: rawEndWordsSchema, recordFor: args.recordFor,
    parts: [{ text: endWordsUser(args) }],
  }), deps.timeoutMs ?? END_WORDS_TIMEOUT_MS) as { line?: unknown; button?: unknown } | null;
  // Only these two are handed on, so nothing else the model says can reach the page.
  const words = cleanEndWords({ line: raw?.line, button: raw?.button });
  if (!words?.line || !words.button) throw new Error("the end card words were empty or too long");
  return { line: words.line, button: words.button };
}
