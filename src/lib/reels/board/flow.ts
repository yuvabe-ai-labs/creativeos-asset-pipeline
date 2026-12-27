import "server-only";
import type { RecordFor } from "@/lib/generations/record-for";
import { generateStructured } from "@/lib/image-analysis/gemini";
import { buildFlowUser, rawFlowSchema, reelFlowPrompt, REEL_FLOW_SYSTEM, type RawFlow } from "@/prompts/reel-flow";
import type { ScriptInput } from "@/prompts/reel-script";
import { SHOT_TEXT_MAX } from "../constants";
import type { Reel, ShotText } from "../schema";

// The rewrite to flow (D721): the model's answer checked against the reel. Only begins, line and
// speaker can change; a silent reel (music, or nobody on screen) keeps every line and speaker.

export type FlowChange = { shotId: string; changes: Partial<Pick<ShotText, "begins" | "line" | "speaker">> };

const word = (v: unknown) => (typeof v === "string" ? v : "").trim().slice(0, SHOT_TEXT_MAX);

/** The shots that really changed. Throws when the model did not write one entry per shot. */
export function cleanFlow(raw: RawFlow, reel: Reel): FlowChange[] {
  const shots = [...reel.shots].sort((a, b) => a.position - b.position);
  if (raw.shots.length !== shots.length) throw new Error(`The rewrite has ${raw.shots.length} entries for ${shots.length} shots.`);
  const silent = reel.sound === "music" || reel.onScreen === "none";
  return shots.flatMap((shot, i) => {
    const old = shot.text;
    const entry = raw.shots[i];
    const changes: FlowChange["changes"] = {};
    const begins = word(entry.begins);
    if (begins && begins !== old.begins) changes.begins = begins;
    if (!silent) {
      const line = word(entry.line);
      const speaker = line ? word(entry.speaker) || old.speaker : "";
      if (line !== old.line) changes.line = line;
      if (speaker !== old.speaker) changes.speaker = speaker;
    }
    return Object.keys(changes).length ? [{ shotId: shot.id, changes }] : [];
  });
}

type Deps = { generate?: typeof generateStructured; recordFor?: RecordFor };

/** One model call. Its cost is recorded for `recordFor`; nothing is charged or saved here. */
export async function flowReel(input: ScriptInput, deps: Deps = {}): Promise<FlowChange[]> {
  const generate = deps.generate ?? generateStructured;
  const raw = await generate({
    model: reelFlowPrompt.model, system: REEL_FLOW_SYSTEM, schema: rawFlowSchema,
    parts: [{ text: buildFlowUser(input) }], recordFor: deps.recordFor,
  });
  return cleanFlow(raw, input.reel);
}
