import type { HeardWord } from "../schema";
import { namesOf } from "./check";
import { spellFromScript } from "./spell";

// From the words heard in a clip to the words its captions draw (D732, D733). The finish run and
// the board's preview both call this, so a preview never shows a word the finished reel would not.

/** `shown`: the caption words, spelt as the script spells them, each with its own time. `leftOut`:
 *  the words the script does not have, each named once, in the order they were said. */
export function captionWords(heard: HeardWord[], script: string[], clipSeconds: number): { shown: HeardWord[]; leftOut: string[] } {
  // A word timed at or after the clip's end can never be on screen.
  const inClip = heard.filter((w) => w.start < clipSeconds);
  // The script the clip was made from spells the names. A word it does not have at all (an ad-lib)
  // is left out of the captions without asking.
  const spelt = spellFromScript(inClip, script);
  return { shown: spelt.words.filter((_, i) => !spelt.strangers.includes(i)), leftOut: namesOf(spelt.words, spelt.strangers) };
}
