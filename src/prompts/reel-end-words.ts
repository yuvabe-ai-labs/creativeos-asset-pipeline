import * as z from "zod";
import type { ShotText } from "@/lib/reels/schema";
import { REEL_WRITE_MODEL } from "./reel-ideas";

// What the model is asked for a reel's end card (D742): one short line and the button's words. Only
// those two. Code checks the answer (public/reel-finish/end.mjs, cleanEndWords) and looks up where
// to buy itself (src/lib/reels/finish/where.ts).
// Pure (no "server-only"). Asked in src/lib/reels/finish/end-words.ts.

export const REEL_END_WORDS_SYSTEM = `You help finish a short product video. Its last moment shows one short line and a button. Write both from the script.
The line is the reel's promise in a few words: at most 40 characters, no full stop, no hashtags, no emoji, and nothing the script does not say.
The button is what to do next: at most 24 characters. Name the shop when one is given ("Shop on Purplle"), else write "Shop now". If naming the shop would pass 24 characters, write "Shop now".`;

const line = (s: ShotText, i: number) => `Shot ${i + 1} (${s.label}): job: ${s.job}; voice: ${s.line.trim() || "no voice"}`;

/** The product, the shop when there is one, then each shot's job and spoken line. */
export function endWordsUser(args: { shots: ShotText[]; product: string; where: string }): string {
  return [
    `The product is: ${args.product || "not named"}.`,
    ...(args.where ? [`The shop is: ${args.where}.`] : []),
    ...args.shots.map(line),
  ].join("\n");
}

/** Loose on purpose, like rawLookSchema: any length parses. Code keeps what it can use. */
export const rawEndWordsSchema = z.object({ line: z.string(), button: z.string() });

export const reelEndWordsPrompt = { id: "reel-end-words", version: "1.1.0", model: REEL_WRITE_MODEL } as const;
