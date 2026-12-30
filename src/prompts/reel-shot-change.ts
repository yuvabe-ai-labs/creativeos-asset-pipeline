import * as z from "zod";
import type { ReelShot } from "@/lib/reels/schema";
import { REEL_WRITE_MODEL } from "./reel-ideas";
import { REEL_SOUND_RULE } from "./reel-sound-rule";
import type { ScriptInput } from "./reel-script";

// What the model is asked when a person redraws a shot with a note (D703): the shot's words,
// rewritten only where the note asks. It reads the reel, this shot, the product's details, what a
// reel may say about it and the category's rules, and nothing about who sells it (D681). Pure (no
// "server-only"). Its answer is checked in src/lib/reels/board/change.ts.

export const REEL_SHOT_CHANGE_SYSTEM = `You change one shot of a short product reel, following a note from the person making it. You return every word of the shot: the ones the note asks to change, rewritten; every other one exactly as it was given, character for character.

- Change only what the note asks for. A note about one thing (a hand, the framing, the light) leaves everything else untouched.
- Write as the shot is written: plain, concrete, what the camera sees. One or two short sentences a word.
- The shot keeps its place in the reel, its job and its length: never add a second action that needs more time.
- The product is the real one described. Never invent an ingredient, a result or a claim.
${REEL_SOUND_RULE}
- A spoken line claims only what a "may say" line says. When the reel's sound is music, or nobody is on screen, line stays empty.
- The person comes first: what they ask the shot to show is never a broken rule, even when a rule asks for something else. Make the change they asked for. A rule applies only to how you write it.
- refused: leave it empty when you made the change. When the note can't be followed (it adds a claim the product may not make, asks for another shot, or asks to change the shot's job or length), change nothing and say why in one short plain sentence, addressed to the person. Never refuse because of a rule.`;

export const rawShotChangeSchema = z.object({
  refused: z.string(), happens: z.string(), framing: z.string(), movement: z.string(), product: z.string(),
  begins: z.string(), camera: z.string(), light: z.string(), sound: z.string(), line: z.string(),
});
export type RawShotChange = z.infer<typeof rawShotChangeSchema>;

export type ShotChangeInput = ScriptInput & { shot: ReelShot; note: string };

export function buildChangeUser(input: ShotChangeInput): string {
  const { reel, shot, note, maySay, rules, details } = input;
  const t = shot.text;
  return [
    `The reel: ${reel.title}`,
    `Concept: ${reel.conceptName}. On screen: ${reel.onScreen}. Sound: ${reel.sound}.`,
    `Place: ${reel.place}`,
    "",
    `Shot ${shot.position + 1} of ${reel.shots.length} (${t.label}, ${t.seconds} s). Its job: ${t.job}`,
    `- happens: ${t.happens}`,
    `- framing: ${t.framing}`,
    `- movement: ${t.movement}`,
    `- product: ${t.product}`,
    `- begins: ${t.begins}`,
    `- camera: ${t.camera}`,
    `- light: ${t.light}`,
    `- sound: ${t.sound}`,
    `- line: ${t.line}`,
    "",
    "The note:",
    note,
    "",
    `The product: ${reel.productName}`,
    ...details.map((d) => `- ${d.name}: ${d.value}`),
    "",
    "What the reel may say about it:",
    ...(maySay.length ? maySay.map((c) => `- ${c}`) : ["- nothing: the line claims nothing about the product"]),
    "",
    "Rules:",
    ...rules.map((r) => `- ${r}`),
  ].join("\n");
}

export const reelShotChangePrompt = { id: "reel-shot-change", version: "1.2.0", model: REEL_WRITE_MODEL } as const;
