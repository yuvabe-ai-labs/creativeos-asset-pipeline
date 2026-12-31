import { buildLines } from "../../../../public/reel-finish/captions.mjs";
import { TOO_BRIEF_SECONDS, noteTooBrief } from "../constants";
import type { FinishNote, HeardWord } from "../schema";

// The check on a reel's captions (D732). Code decides (D726). Words that are not in the script are
// left out before this runs (run.ts); what is noted here is only said. It reads the same lines the page draws.

/** A word as a person would name it: without the punctuation around it. */
const bare = (text: string) => text.replace(/^[^\p{L}\p{M}\p{N}]+/u, "").replace(/[^\p{L}\p{M}\p{N}]+$/u, "") || text;

/** The words at these indexes, each named once, in the order they were said. */
export function namesOf(words: HeardWord[], indexes: number[]): string[] {
  const named = new Map<string, string>();
  for (const i of indexes) {
    const name = bare(words[i].text);
    if (!named.has(name.toLowerCase())) named.set(name.toLowerCase(), name);
  }
  return [...named.values()];
}

/** `words` are the captions' words as they will be drawn; `clipSeconds` the clip's own length;
 *  `limits` the line limits of the style they are drawn in (the plain ones when none is given). */
export function checkCaptions(args: { words: HeardWord[]; clipSeconds: number; limits?: { maxWords: number; maxChars: number } }): { notes: FinishNote[] } {
  const { words, clipSeconds, limits } = args;
  const lines = buildLines(words, clipSeconds, limits) as Array<{ start: number; end: number }>;
  const brief = lines.filter((line) => line.end - line.start < TOO_BRIEF_SECONDS).length;
  const notes: FinishNote[] = brief > 0 ? [{ key: "too-brief", text: noteTooBrief(brief) }] : [];
  return { notes };
}
