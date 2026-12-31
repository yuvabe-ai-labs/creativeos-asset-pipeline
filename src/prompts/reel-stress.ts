import * as z from "zod";
import { REEL_WRITE_MODEL } from "./reel-ideas";

// What the model is asked when a reel's captions are styled (D726, D734): to rank the caption words
// a viewer must remember. It only ranks. Code picks from the ranking (one a line, never a small
// joining word, one word in five: public/reel-finish/captions.mjs). Pure (no "server-only"). Its
// answer is cleaned in src/lib/reels/finish/stress.ts.

export const REEL_STRESS_SYSTEM = `You are given the words of a short product reel's captions, numbered from 0 in the order they are said. Rank the words a viewer must remember, most important first.

- What counts: the concern the product answers, a key ingredient, the result, the product or brand name, and where to buy it.
- Answer with the words' numbers only, never their spellings. Use each number at most once.
- Rank about one word in three, so there is room to choose from. Rank fewer when fewer matter.
- Never rank a small joining word (and, the, with, this, to, of and the like).
- When a name is two words, rank the one that carries it.`;

export const rawStressSchema = z.object({ ranked: z.array(z.number()) });
export type RawStress = z.infer<typeof rawStressSchema>;

/** `lines` are the spoken lines of the script the clip was made from; `words` the caption words as drawn. */
export function stressUser(args: { product: string; lines: readonly string[]; words: ReadonlyArray<{ text: string }> }): string {
  return [
    `The product: ${args.product || "not named"}`,
    "",
    "The script the reel was made from:",
    ...(args.lines.length > 0 ? args.lines.map((line) => `- ${line}`) : ["- (no script kept)"]),
    "",
    `The ${args.words.length} caption words:`,
    ...args.words.map((w, i) => `${i}: ${w.text}`),
  ].join("\n");
}

export const reelStressPrompt = { id: "reel-stress", version: "1.0.0", model: REEL_WRITE_MODEL } as const;
