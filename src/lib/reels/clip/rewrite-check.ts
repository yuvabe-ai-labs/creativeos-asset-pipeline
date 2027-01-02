import { KEEP_OUT_CLOSING } from "./prompt";

// D744 — a model suggests, code decides. A reel clip's prompt, rewritten in Seedance's own form,
// is used only when it keeps the script: the spoken lines word for word, every shot's times, and
// only the pictures that were sent; and, when a storyboard was sent, it still keeps the drawing's
// look out. Otherwise the builder's prompt is sent. Pure: no I/O.

/** The longest rewrite that is used. Seedance's own limit is not known to us. */
export const REWRITE_MAX_CHARS = 12_000;

export type RewriteRefusal = "empty" | "too-long" | "spoken-lines" | "shot-times" | "pictures" | "storyboard-look";

/** A shot's line opens with its times, with or without `Shot N |` before them: `0-2s:` (the
 *  builder), `0–2s:` and `Shot 1 | 0–2s` (GPT-6.3 Astra has written both, on the same day), `[0 – 2 s]`. */
export const SHOT_LINE = /^\W{0,3}(?:shot\s+\d+\W{1,4})?(\d+)\s*s?\s*[-–—]\s*(\d+)\s*s\b/i;
/** A heading of the skill's form, such as 【Event Script】. It ends the shot above it. */
export const HEADING_LINE = /^\s*【/;

const SPOKEN = /\{([^{}]*)\}/g;
// A picture by its number, or a run of them: `@Image 2`, `@Image 2–4`.
const PICTURE = /@Image\s*(\d+)(?:\s*[-–—]\s*(\d+))?/gi;
/** Media the skill has forms for, and a reel clip is never sent. */
const OTHER_MEDIA = /@(?:Video|Audio)\s*\d+/i;
/** A time range wherever it is written, so a shot added in the middle of a line is seen too. */
const ANY_TIME = /(\d+)\s*s?\s*[-–—]\s*(\d+)\s*s\b/gi;
const UPDATE_NOTE = /could not automatically update/i;

const KEEP_THE_REAL_LOOK = "The prompt names a storyboard: keep its statement of the real, photographed look at the start, and keep its list of looks to keep out (sketch, line art, illustration, storyboard panels) at the end. Keep its sentence that the product is never blank in the footage and keeps its printed label.";

/**
 * The user message: the task, then the builder's prompt. The same words the 2 January 2027 test
 * used, without its line about the self-update section (that section is not in the skill given).
 * A prompt sent with a storyboard adds one line, asking for what the check below looks for.
 */
export function rewriteBrief(builderPrompt: string, pictureCount: number): string {
  const pictures = pictureCount > 0
    ? `It was submitted with ${pictureCount} reference images, in this upload order: @Image 1 to @Image ${pictureCount}. Each image follows its name below. Look at them, as the skill's "Assets Are Readable" state requires.`
    : "It was submitted with no reference images.";
  return [
    "Apply the skill in your instructions to one task.",
    `The user's input is the prompt below. It is a video generation task with no reference video. ${pictures}`,
    "Follow the skill exactly as written: its principles, asset-role rules, templates, output contract and final checklist. Add no improvement of your own that the skill does not call for, and leave out nothing it requires.",
    "Return the optimized prompt only, as plain text. Put nothing before it and nothing after it: no note, no heading of your own, no code fence.",
    ...(builderPrompt.includes(KEEP_OUT_CLOSING) ? [KEEP_THE_REAL_LOOK] : []),
    "",
    "The user's input:",
    "",
    builderPrompt,
  ].join("\n");
}

/** The model's answer with a wrapping code fence and any "could not automatically update" line removed. */
export function cleanRewrite(raw: string): string {
  // The note first: it may sit above a fenced prompt.
  const text = raw.replace(/\r\n/g, "\n").split("\n").filter((line) => !UPDATE_NOTE.test(line)).join("\n").trim();
  const fenced = /^```[^\n]*\n([\s\S]*?)\n?```$/.exec(text);
  return (fenced ? fenced[1] : text).trim();
}

type Shot = { start: number; end: number; spoken: string[] };

/** The same words, however the quote marks are drawn and the spaces fall. */
const sameWords = (line: string) => line.replace(/[’‘]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, " ").trim();
const spokenIn = (text: string) => [...text.matchAll(SPOKEN)].map((m) => sameWords(m[1]));

/** Each shot with the lines spoken in it, and the lines spoken outside any shot. */
function readShots(prompt: string): { shots: Shot[]; outside: string[] } {
  const shots: Shot[] = [];
  const blocks: string[] = [];
  let outside = "";
  let open = false;
  for (const line of prompt.split("\n")) {
    const time = SHOT_LINE.exec(line);
    if (time) {
      shots.push({ start: Number(time[1]), end: Number(time[2]), spoken: [] });
      blocks.push(line);
      open = true;
    } else if (HEADING_LINE.test(line)) {
      open = false;
    } else if (open) {
      blocks[blocks.length - 1] += `\n${line}`;
    } else {
      outside += `\n${line}`;
    }
  }
  shots.forEach((shot, i) => { shot.spoken = spokenIn(blocks[i]); });
  return { shots, outside: spokenIn(outside) };
}

const sameList = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((x, i) => x === b[i]);

export function checkRewrite(args: { builderPrompt: string; rewrite: string; pictureCount: number }):
  { ok: true; prompt: string } | { ok: false; reason: RewriteRefusal } {
  const prompt = cleanRewrite(args.rewrite);
  if (!prompt) return { ok: false, reason: "empty" };
  if (prompt.length > REWRITE_MAX_CHARS) return { ok: false, reason: "too-long" };

  const own = readShots(args.builderPrompt.replace(/\r\n/g, "\n"));
  const theirs = readShots(prompt);
  const sameTimes = own.shots.length === theirs.shots.length
    && own.shots.every((shot, i) => shot.start === theirs.shots[i].start && shot.end === theirs.shots[i].end);
  if (!sameTimes) return { ok: false, reason: "shot-times" };
  // No time range anywhere that is not one of the shots': a shot added in the middle of a line.
  const times = new Set(own.shots.map((shot) => `${shot.start}-${shot.end}`));
  if ([...prompt.matchAll(ANY_TIME)].some((m) => !times.has(`${Number(m[1])}-${Number(m[2])}`))) return { ok: false, reason: "shot-times" };

  const sameSpoken = theirs.outside.length === 0 && own.outside.length === 0
    && own.shots.every((shot, i) => sameList(shot.spoken, theirs.shots[i].spoken));
  if (!sameSpoken) return { ok: false, reason: "spoken-lines" };

  const isSent = (n: number) => n >= 1 && n <= args.pictureCount;
  const sent = [...prompt.matchAll(PICTURE)].every((m) => isSent(Number(m[1])) && (m[2] === undefined || isSent(Number(m[2]))));
  if (!sent || OTHER_MEDIA.test(prompt)) return { ok: false, reason: "pictures" };

  // A storyboard was sent: however it is reworded, the drawing's look must still be ruled out.
  if (args.builderPrompt.includes(KEEP_OUT_CLOSING) && !(/sketch/i.test(prompt) && /line art/i.test(prompt))) {
    return { ok: false, reason: "storyboard-look" };
  }

  return { ok: true, prompt };
}
