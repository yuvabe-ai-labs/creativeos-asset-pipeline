import { buildLines } from "../../../../public/reel-finish/captions.mjs";
import { TOO_BRIEF_SECONDS, faultNotInScript, noteTooBrief } from "../constants";
import type { FinishFault, FinishNote, HeardWord } from "../schema";

// The check on a reel's captions (D732). Code decides (D726). What it finds is said under the clip
// for a person to approve changing; a note is only said. It reads the same lines the page draws.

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

/** `words` are the captions' words as they will be drawn; `strangers` the indexes of those that are
 *  not in the script (spellFromScript); `clipSeconds` the clip's own length. */
export function checkCaptions(args: { words: HeardWord[]; strangers: number[]; clipSeconds: number }): { faults: FinishFault[]; notes: FinishNote[] } {
  const { words, strangers, clipSeconds } = args;
  const strange = namesOf(words, strangers);
  const faults: FinishFault[] = strange.length > 0 ? [{ key: "not-in-script", text: faultNotInScript(strange) }] : [];
  const lines = buildLines(words, clipSeconds) as Array<{ start: number; end: number }>;
  const brief = lines.filter((line) => line.end - line.start < TOO_BRIEF_SECONDS).length;
  const notes: FinishNote[] = brief > 0 ? [{ key: "too-brief", text: noteTooBrief(brief) }] : [];
  return { faults, notes };
}
