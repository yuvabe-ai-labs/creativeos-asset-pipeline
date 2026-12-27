import "server-only";
import type { RecordFor } from "@/lib/generations/record-for";
import { generateStructured } from "@/lib/image-analysis/gemini";
import { buildScriptUser, paceNote, rawScriptSchema, reelScriptPrompt, REEL_SCRIPT_SYSTEM, type RawScript, type ScriptInput } from "@/prompts/reel-script";
import { tooLongToSay, wordCount, wordsThatFit } from "../pace";
import { REEL_LIMITS } from "../constants";
import type { Reel, ShotText } from "../schema";

// The script of one reel (D701): the model's seconds, sound and lines laid over the idea's shots.
// The shots themselves are never taken from the model's answer.

/** Whole seconds that add up to a reel's length, each shot at least one, in the model's proportions. */
export function scaleSeconds(given: number[]): number[] {
  const total = REEL_LIMITS.seconds;
  const weights = given.map((s) => (Number.isFinite(s) && s > 0 ? s : 0));
  const sum = weights.reduce((a, b) => a + b, 0);
  const exact = weights.map((w) => (sum > 0 ? (w * total) / sum : total / given.length));
  const out = exact.map((e) => Math.max(1, Math.floor(e)));
  let left = total - out.reduce((a, b) => a + b, 0);
  // Give what is left to the shots cut shortest by rounding; take what is over from the longest.
  while (left > 0) {
    const i = exact.reduce((best, e, at) => (e - out[at] > exact[best] - out[best] ? at : best), 0);
    out[i] += 1;
    left -= 1;
  }
  while (left < 0) {
    const i = out.reduce((best, s, at) => (s > out[best] ? at : best), 0);
    if (out[i] <= 1) break;
    out[i] -= 1;
    left += 1;
  }
  return out;
}

/** The reel's shots with their script. Throws when the model did not write one entry per shot. */
export function cleanScript(raw: RawScript, reel: Reel): ShotText[] {
  const shots = [...reel.shots].sort((a, b) => a.position - b.position);
  if (raw.shots.length !== shots.length) throw new Error(`The script has ${raw.shots.length} entries for ${shots.length} shots.`);
  const seconds = scaleSeconds(raw.shots.map((s) => s.seconds));
  const silent = reel.sound === "music" || reel.onScreen === "none";
  return shots.map((shot, i) => {
    const line = silent ? "" : raw.shots[i].line.trim();
    return { ...shot.text, seconds: seconds[i], sound: raw.shots[i].sound.trim(), line, speaker: line ? raw.shots[i].speaker.trim() : "" };
  });
}

type Deps = { generate?: typeof generateStructured; recordFor?: RecordFor };

/** The lines too long for their shots, numbered from 1. */
export function linesTooLong(shots: ShotText[]): Array<{ shot: number; seconds: number; words: number; fit: number }> {
  return shots.flatMap((s, i) => (tooLongToSay(s.line, s.seconds) ? [{ shot: i + 1, seconds: s.seconds, words: wordCount(s.line), fit: wordsThatFit(s.seconds) }] : []));
}

/** One model call, and one more when the first script is too fast to say (D719). The second
 *  answer is kept only when it is better; a script still too fast is kept all the same, and the
 *  board marks its long lines. Each call's cost is recorded for `recordFor`; nothing is charged. */
export async function writeScript(reel: Reel, input: ScriptInput, deps: Deps = {}): Promise<ShotText[]> {
  const generate = deps.generate ?? generateStructured;
  const ask = async (text: string) => cleanScript(await generate({
    model: reelScriptPrompt.model, system: REEL_SCRIPT_SYSTEM, schema: rawScriptSchema, parts: [{ text }], recordFor: deps.recordFor,
  }), reel);
  const user = buildScriptUser(input);
  const first = await ask(user);
  const over = linesTooLong(first);
  if (over.length === 0) return first;
  try {
    const second = await ask(user + paceNote(over));
    return linesTooLong(second).length < over.length ? second : first;
  } catch (e) {
    console.error("[template-reel-board] the slower script could not be written; the first is kept", { reelId: reel.id, error: e instanceof Error ? e.message : e });
    return first;
  }
}
