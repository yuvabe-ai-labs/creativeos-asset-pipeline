import type { HeardWord } from "../schema";

// A reel's captions are spelt as its script spells them (D732). The speech service hears sounds, so
// it writes "Purple" for "Purplle" and "12" for "twelve"; the script the clip was made from knows
// better. Code decides (D726): no model is asked. Pure, so the task and the tests share it.
//
// Two rules keep it honest. A heard word takes a script word's spelling only when the two are
// plausibly the same word, so a caption never shows a word nobody said. And a word is called a
// stranger only when the script has it in no form (apart, joined, as a number, as a contraction),
// so taking strangers out never removes something the script says.

/** A letter in any alphabet, with the marks that belong to it (a Hindi vowel sign, an accent). */
const OUTSIDE = /[^\p{L}\p{M}\p{N}]+/gu;
/** What two spellings of one word have in common: its letters and digits, lower case. */
const key = (text: string) => text.normalize("NFC").toLowerCase().replace(OUTSIDE, "");
/** A script word without the punctuation around it; an apostrophe inside it stays. */
const core = (text: string) => text.replace(/^[^\p{L}\p{M}\p{N}]+/u, "").replace(/[^\p{L}\p{M}\p{N}]+$/u, "");
/** The punctuation a word was heard with: it decides where a caption line ends. */
const closing = (text: string) => text.match(/[.,!?;:…]+["”’)]*$/)?.[0] ?? "";

const NUMBER_WORDS = new Set(("zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen " +
  "twenty thirty forty fifty sixty seventy eighty ninety hundred thousand lakh crore million billion").split(" "));
/** A number, as digits or as an English word: "25" and "twenty five" are the same thing said. */
const isNumber = (k: string) => /^\p{N}+$/u.test(k) || NUMBER_WORDS.has(k);

/** The stems English writes oddly before n't. */
const NT_STEMS: Record<string, string> = { ca: "can", wo: "will", sha: "shall" };
/** What a short ending after an apostrophe stands for. */
const ENDINGS: Record<string, string[]> = { s: ["is", "has"], re: ["are"], ve: ["have"], ll: ["will"], d: ["would", "had"], m: ["am"] };
/** The words a symbol is said as. */
const SYMBOLS: Record<string, string[]> = { "₹": ["rupees", "rupee"], "$": ["dollars", "dollar"], "€": ["euros", "euro"], "£": ["pounds", "pound"], "%": ["percent"] };

/** The smaller words inside one written word: "well-known" is well + known, "SPF50" is SPF + 50,
 *  "don't" is do + not, "it's" is it. `said` adds what its ending or a symbol stands for. */
function parts(text: string, said = false): string[] {
  const t = text.normalize("NFC").toLowerCase().replace(/[‘’]/g, "'");
  const nt = t.match(/^(.*?)(\p{L}+)n't\P{L}*$/u);
  if (nt) return [NT_STEMS[nt[2]] ?? nt[2], "not"];
  const ending = t.match(/^(.*\p{L})'(s|re|ve|ll|d|m)\P{L}*$/u);
  const out = (ending ? ending[1] : t).replace(/(\p{L})(?=\p{N})|(\p{N})(?=\p{L})/gu, "$1$2 ").split(/[^\p{L}\p{M}\p{N}]+/u).filter(Boolean);
  if (said) {
    if (ending) out.push(...ENDINGS[ending[2]]);
    for (const [symbol, words] of Object.entries(SYMBOLS)) if (t.includes(symbol)) out.push(...words);
  }
  return out;
}

/** How many letters must change to turn one word into the other. */
function distance(a: string, b: string): number {
  const [x, y] = [[...a], [...b]];
  let row = y.map((_, j) => j + 1);
  for (let i = 0; i < x.length; i++) {
    let [diag, left] = [i, i + 1];
    row = row.map((up, j) => {
      const cell = Math.min(up + 1, left + 1, diag + (x[i] === y[j] ? 0 : 1));
      [diag, left] = [up, cell];
      return cell;
    });
  }
  return y.length === 0 ? x.length : row[y.length - 1];
}

/** Plausibly the same word, heard differently: a name a letter or two off ("Purple", "Purplle"),
 *  or a number as digits against a number as a word. Short words must match exactly. */
function alike(heard: string, script: string): boolean {
  if (!heard || !script) return false;
  if (isNumber(heard) && isNumber(script)) return true;
  const longest = Math.max([...heard].length, [...script].length);
  return distance(heard, script) <= Math.floor(longest * 0.4);
}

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
  const written = lines.flatMap((line) => line.split(/\s+/)).filter((w) => key(w) || parts(w, true).length > 0);
  // A hyphen, a dash or a slash joins words that are said apart.
  const script = written.flatMap((w) => w.split(/[-\u2010-\u2015/]+/)).filter((w) => key(w));
  if (script.length === 0) return { words, strangers: [] };
  const heardKeys = words.map((w) => key(w.text));
  const scriptKeys = script.map(key);
  const inScript = new Set([...scriptKeys, ...written.map(key), ...written.flatMap((w) => parts(w, true))]);
  const scriptCounts = scriptKeys.some(isNumber);
  const known = (i: number) =>
    inScript.has(heardKeys[i]) || (scriptCounts && isNumber(heardKeys[i])) || parts(words[i].text).every((p) => inScript.has(p) || (scriptCounts && isNumber(p)));

  const spelt = new Map<number, number>(); // heard index → script index
  const pairs = anchors(heardKeys, scriptKeys);
  // Between two anchors (or an end), a gap of the same length is the same words heard differently,
  // each taken only when it is alike.
  let [fromHeard, fromScript] = [0, 0];
  for (const [h, s] of [...pairs, [words.length, script.length] as [number, number]]) {
    if (h - fromHeard === s - fromScript) {
      for (let k = 0; k < h - fromHeard; k++) if (alike(heardKeys[fromHeard + k], scriptKeys[fromScript + k])) spelt.set(fromHeard + k, fromScript + k);
    }
    if (h < words.length) spelt.set(h, s);
    [fromHeard, fromScript] = [h + 1, s + 1];
  }

  const strangers: number[] = [];
  const out = words.map((word, i) => {
    const at = spelt.get(i);
    if (at === undefined) {
      if (heardKeys[i] && !known(i)) strangers.push(i);
      return word;
    }
    const text = core(script[at]) + closing(word.text);
    return text === word.text ? word : { ...word, text };
  });
  return { words: out, strangers };
}
