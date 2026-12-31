import "server-only";
import { generateStructured } from "@/lib/image-analysis/gemini";
import type { RecordFor } from "@/lib/generations/record-for";
import { REEL_STRESS_SYSTEM, rawStressSchema, reelStressPrompt, stressUser } from "@/prompts/reel-stress";
import type { HeardWord } from "../schema";

// Ranking a clip's caption words to stress (D726, D734). One model call per clip; the run keeps the
// answer on the finish, so a reel finished again in another style is never ranked again.

type Deps = { ask?: typeof generateStructured };

/** The model's ranking as word indexes, most important first, with anything that is not a word of
 *  this clip removed and repeats dropped. The call's cost is recorded for `recordFor` and charged
 *  to nobody. Throws when the call fails: the run decides what that means. */
export async function rankStressed(
  args: { words: HeardWord[]; lines: string[]; product: string; recordFor?: RecordFor },
  deps: Deps = {},
): Promise<number[]> {
  const ask = deps.ask ?? generateStructured;
  const raw: unknown = await ask({
    model: reelStressPrompt.model, system: REEL_STRESS_SYSTEM, schema: rawStressSchema,
    parts: [{ text: stressUser(args) }], recordFor: args.recordFor,
  });
  const ranked = (raw as { ranked?: unknown } | null)?.ranked;
  if (!Array.isArray(ranked)) return [];
  const kept = ranked.filter((i): i is number => Number.isInteger(i) && i >= 0 && i < args.words.length);
  return [...new Set(kept)];
}
