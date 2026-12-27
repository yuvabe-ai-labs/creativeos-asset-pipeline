import "server-only";
import type { RecordFor } from "@/lib/generations/record-for";
import { generateStructured } from "@/lib/image-analysis/gemini";
import { buildAddUser, rawShotAddSchema, reelShotAddPrompt, REEL_SHOT_ADD_SYSTEM, type RawShotAdd } from "@/prompts/reel-shot-add";
import type { ScriptInput } from "@/prompts/reel-script";
import { ADDED_SHOT_SECONDS, NOTE_NOT_FOLLOWED, SHOT_TEXT_MAX } from "../constants";
import type { Reel, ShotText } from "../schema";
import { NOT_REFUSED } from "./change";

// A new shot written from a person's note (D721): the model's answer checked and cut to what a
// shot keeps. Its job is the note; its seconds are a whole number from 1 to 5.

export type AddedShot = { text: ShotText } | { refused: string };

const word = (v: unknown) => (typeof v === "string" ? v : "").trim().slice(0, SHOT_TEXT_MAX);

export function cleanAdded(raw: RawShotAdd, reel: Pick<Reel, "sound" | "onScreen">, note: string): AddedShot {
  const refused = word(raw.refused);
  if (!NOT_REFUSED.has(refused.toLowerCase().replace(/[.!]+$/, ""))) return { refused };
  const happens = word(raw.happens);
  if (!happens) return { refused: NOTE_NOT_FOLLOWED };
  const { min, max, fallback } = ADDED_SHOT_SECONDS;
  const seconds = Number.isFinite(raw.seconds) ? Math.min(max, Math.max(min, Math.round(raw.seconds))) : fallback;
  const silent = reel.sound === "music" || reel.onScreen === "none";
  const line = silent ? "" : word(raw.line);
  return {
    text: {
      label: raw.label, job: note.trim().slice(0, SHOT_TEXT_MAX), begins: word(raw.begins), camera: word(raw.camera), light: word(raw.light),
      happens, framing: word(raw.framing), movement: word(raw.movement), product: word(raw.product),
      seconds, sound: word(raw.sound), line, speaker: line ? word(raw.speaker) : "",
    },
  };
}

type Deps = { generate?: typeof generateStructured; recordFor?: RecordFor };

/** One model call. Its cost is recorded for `recordFor`; nothing is charged here. */
export async function writeShot(input: ScriptInput, at: number, note: string, deps: Deps = {}): Promise<AddedShot> {
  const generate = deps.generate ?? generateStructured;
  const raw = await generate({
    model: reelShotAddPrompt.model, system: REEL_SHOT_ADD_SYSTEM, schema: rawShotAddSchema,
    parts: [{ text: buildAddUser({ ...input, at, note }) }], recordFor: deps.recordFor,
  });
  return cleanAdded(raw, input.reel, note);
}
