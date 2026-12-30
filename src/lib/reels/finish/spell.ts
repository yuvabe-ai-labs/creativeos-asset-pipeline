import type { HeardWord } from "../schema";

// A reel's captions are spelt as its script spells them (D732). The speech service hears sounds, so
// it writes "Purple" for "Purplle" and "12" for "twelve"; the script the clip was made from knows
// better. Code decides (D726): no model is asked. Pure, so the task and the tests share it.

/** What two spellings of one word have in common: its letters and digits, lower case. */
const key = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
/** A script word without the punctuation around it; an apostrophe inside it stays. */
const core = (text: string) => text.replace(/^[^\p{L}\p{N}]+/u, "").replace(/[^\p{L}\p{N}]+$/u, "");
/** The punctuation a word was heard with: it decides where a caption line ends. */
const closing = (text: string) => text.match(/[.,!?;:…]+["”’)]*$/)?.[0] ?? "";

/** Pairs of [heard index, script index]: the longest run of words the two share, in order. */
function anchors(heard: string[], script: string[]): Array<[number, number]> {
  const [n, m] = [heard.length, script.length];
  // lcs[i][j]: the longest shared run of heard[i..] and script[j..].
  const lcs = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      lcs[i][j] = heard[i] && heard[i] === script[j] ? lcs[i + 1][j + 1] + 1 : Math.max(lcs[i + 1][j], lcs[i][j + 1]);
    }
  }
  const pairs: Array<[number, number]> = [];
  for (let i = 0, j = 0; i < n && j < m;) {
    if (heard[i] && heard[i] === script[j]) pairs.push([i++, j++]);
    else if (lcs[i + 1][j] >= lcs[i][j + 1]) i++;
    else j++;
  }
  return pairs;
}

/** The heard words with the script's spelling, at the same times. `strangers` are the indexes of
 *  the words that are not in the script at all. With no script, nothing is changed or strange. */
export function spellFromScript(words: HeardWord[], lines: string[]): { words: HeardWord[]; strangers: number[] } {
  const script = lines.flatMap((line) => line.split(/\s+/)).filter((w) => key(w));
  if (script.length === 0) return { words, strangers: [] };
  const heardKeys = words.map((w) => key(w.text));
  const scriptKeys = script.map(key);
  const inScript = new Set(scriptKeys);

  const spelt = new Map<number, number>(); // heard index → script index
  const pairs = anchors(heardKeys, scriptKeys);
  // Between two anchors (or an end), gaps of the same length are the same words, heard differently.
  let [fromHeard, fromScript] = [0, 0];
  for (const [h, s] of [...pairs, [words.length, script.length] as [number, number]]) {
    if (h - fromHeard === s - fromScript) for (let k = 0; k < h - fromHeard; k++) spelt.set(fromHeard + k, fromScript + k);
    if (h < words.length) spelt.set(h, s);
    [fromHeard, fromScript] = [h + 1, s + 1];
  }

  const strangers: number[] = [];
  const out = words.map((word, i) => {
    const at = spelt.get(i);
    if (at === undefined) {
      if (heardKeys[i] && !inScript.has(heardKeys[i])) strangers.push(i);
      return word;
    }
    const text = core(script[at]) + closing(word.text);
    return text === word.text ? word : { ...word, text };
  });
  return { words: out, strangers };
}
