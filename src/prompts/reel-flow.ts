import * as z from "zod";
import { WORDS_PER_SECOND, wordsThatFit } from "@/lib/reels/pace";
import { REEL_WRITE_MODEL } from "./reel-ideas";
import { productLines, reelLines, type ScriptInput } from "./reel-script";

// What the model is asked after a person adds, removes or moves shots (D721): to rewrite only what
// joins them (begins, line, speaker). Pure (no "server-only"). Its answer is checked in
// src/lib/reels/board/flow.ts.

export const REEL_FLOW_SYSTEM = `The shots of a short product reel have been put in a new order, or one was added or taken out. You rewrite only what joins them, so the reel reads as one story again. You return one entry per shot, in the order given.

- begins: how the shot picks up from the shot before it. Keep it when it still fits.
- line: what is said in the shot. The lines together tell the reel's story in order, in the person's own voice: one voice-over that runs across the shots, never a list of separate facts about the product. Keep a line that still fits where it now sits; rewrite one that no longer does.
- A voice says about ${WORDS_PER_SECOND} words a second. Each shot's seconds are given and never change: count the words of every line against them. Leave a short shot silent, or let one sentence run over neighbouring shots, a few words in each. Say less, never faster.
- A line claims only what a "may say" line says. When the reel's sound is music, or nobody is on screen, every line stays empty.
- speaker: who says the line; empty when the line is.
- Never change what happens in a shot, its framing, movement, camera, light or product. They are given so you know what is on screen.
- Follow every rule listed.`;

export const rawFlowSchema = z.object({ shots: z.array(z.object({ begins: z.string(), line: z.string(), speaker: z.string() })) });
export type RawFlow = z.infer<typeof rawFlowSchema>;

export function buildFlowUser(input: ScriptInput): string {
  const { reel } = input;
  const shots = [...reel.shots].sort((a, b) => a.position - b.position);
  return [
    ...reelLines(reel),
    "",
    `Its ${shots.length} shots, in their order now:`,
    ...shots.map((s, i) => `${i + 1}. ${s.text.seconds} s (at most ${wordsThatFit(s.text.seconds)} words) — what happens: ${s.text.happens} (framing: ${s.text.framing}; movement: ${s.text.movement}; camera: ${s.text.camera}; light: ${s.text.light}; product: ${s.text.product}) | begins: ${s.text.begins} | line: ${s.text.line} | speaker: ${s.text.speaker}`),
    "",
    ...productLines(input),
  ].join("\n");
}

export const reelFlowPrompt = { id: "reel-flow", version: "1.0.0", model: REEL_WRITE_MODEL } as const;
