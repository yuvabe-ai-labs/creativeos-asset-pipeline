import { buildLines } from "../../../../public/reel-finish/captions.mjs";
import { FAULT_PAST_END, FAULT_WORDS_SHOWN, PAST_END_SECONDS, TOO_BRIEF_SECONDS, faultMore, faultNotInScript, noteTooBrief } from "../constants";
import type { FinishFault, FinishNote, HeardWord } from "../schema";

// The check on a reel's captions, before its file is made (D732). Code decides (D726). A fault
// stops the reel; a note is let through and said. It reads the same lines the page will draw.

/** A word as a person would name it: without the punctuation around it. */
const bare = (text: string) => text.replace(/^[^\p{L}\p{N}]+/u, "").replace(/[^\p{L}\p{N}]+$/u, "") || text;

/** `words` are the captions' words as they will be drawn; `strangers` the indexes of those that are
 *  not in the script (spellFromScript); `clipSeconds` the clip's own length. */
export function checkCaptions(args: { words: HeardWord[]; strangers: number[]; clipSeconds: number }): { faults: FinishFault[]; notes: FinishNote[] } {
  const { words, strangers, clipSeconds } = args;
  const faults: FinishFault[] = [];

  const strange = [...new Map(strangers.map((i) => [bare(words[i].text).toLowerCase(), bare(words[i].text)])).values()];
  for (const word of strange.slice(0, FAULT_WORDS_SHOWN)) faults.push({ key: "not-in-script", text: faultNotInScript(word) });
  if (strange.length > FAULT_WORDS_SHOWN) faults.push({ key: "not-in-script", text: faultMore(strange.length - FAULT_WORDS_SHOWN) });

  // The page never draws a line past the clip, so a word timed after its end would be cut short or lost.
  if (words.some((w) => w.end > clipSeconds + PAST_END_SECONDS)) faults.push({ key: "past-the-end", text: FAULT_PAST_END });

  const lines = buildLines(words, clipSeconds) as Array<{ start: number; end: number }>;
  const brief = lines.filter((line) => line.end - line.start < TOO_BRIEF_SECONDS).length;
  const notes: FinishNote[] = brief > 0 ? [{ key: "too-brief", text: noteTooBrief(brief) }] : [];
  return { faults, notes };
}
