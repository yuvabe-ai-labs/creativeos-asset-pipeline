import "server-only";
import type { RecordFor } from "@/lib/generations/record-for";
import { generateStructured } from "@/lib/image-analysis/gemini";
import { buildChangeUser, rawShotChangeSchema, reelShotChangePrompt, REEL_SHOT_CHANGE_SYSTEM, type RawShotChange } from "@/prompts/reel-shot-change";
import type { ScriptInput } from "@/prompts/reel-script";
import { NOTE_NOT_FOLLOWED, SHOT_TEXT_MAX } from "../constants";
import type { Reel, ReelShot, ShotText } from "../schema";

// A shot changed from a person's note (D703): the model's rewrite laid over the shot, keeping
// only the words that really changed. Its label, job and seconds are never taken from the answer.

/** The words a note may change. The speaker goes only when its line does. */
const KEYS = ["happens", "framing", "movement", "product", "begins", "camera", "light", "sound", "line"] as const;
/** What the model writes in `refused` when it refuses nothing, besides leaving it empty. */
export const NOT_REFUSED = new Set(["", "none", "no", "n/a", "na", "-"]);

export type ShotChange = { changes: Partial<ShotText> } | { refused: string };

export function cleanChange(raw: RawShotChange, reel: Pick<Reel, "sound" | "onScreen">, shot: ReelShot): ShotChange {
  const refused = raw.refused.trim();
  if (!NOT_REFUSED.has(refused.toLowerCase().replace(/[.!]+$/, ""))) return { refused: refused.slice(0, SHOT_TEXT_MAX) || NOTE_NOT_FOLLOWED };
  const silent = reel.sound === "music" || reel.onScreen === "none";
  const changes: Partial<ShotText> = {};
  for (const key of KEYS) {
    const said = (typeof raw[key] === "string" ? raw[key] : "").trim().slice(0, SHOT_TEXT_MAX);
    // A line may be taken out; any other word left empty keeps what it had.
    const next = key === "line" ? (silent ? "" : said) : said || shot.text[key];
    if (next !== shot.text[key]) changes[key] = next;
  }
  if (changes.line === "" && shot.text.speaker) changes.speaker = "";
  return { changes };
}

type Deps = { generate?: typeof generateStructured; recordFor?: RecordFor };

/** One model call. Its cost is recorded for `recordFor`; nothing is charged. */
export async function changeShot(shot: ReelShot, note: string, input: ScriptInput, deps: Deps = {}): Promise<ShotChange> {
  const generate = deps.generate ?? generateStructured;
  const raw = await generate({
    model: reelShotChangePrompt.model, system: REEL_SHOT_CHANGE_SYSTEM, schema: rawShotChangeSchema,
    parts: [{ text: buildChangeUser({ ...input, shot, note }) }], recordFor: deps.recordFor,
  });
  return cleanChange(raw, input.reel, shot);
}
