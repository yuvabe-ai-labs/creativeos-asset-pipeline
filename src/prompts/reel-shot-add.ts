import * as z from "zod";
import { BEAT_LABELS } from "@/lib/templates/schema";
import { WORDS_PER_SECOND, wordsThatFit } from "@/lib/reels/pace";
import { REEL_WRITE_MODEL } from "./reel-ideas";
import { REEL_SOUND_RULE } from "./reel-sound-rule";
import { productLines, reelLines, type ScriptInput } from "./reel-script";

// What the model is asked when a person adds a shot to a board (D721): one new shot, written from
// a note, to sit at a given place among the reel's shots. It reads the reel, its shots, the
// product's details, what a reel may say about it and the category's rules, and nothing about who
// sells it (D681). Pure (no "server-only"). Its answer is checked in src/lib/reels/board/add.ts.

export const REEL_SHOT_ADD_SYSTEM = `You write one new shot for a short product reel that already has its shots, following a note from the person making it. The note says what the new shot is for.

- Write the shot the way the reel's other shots are written: plain, concrete, what the camera sees. One or two short sentences a word. Match their camera, light and place unless the note asks otherwise.
- It is one shot with one action. It sits between the shot before it and the shot after it: begins says how it picks up from the shot before.
- label: the kind of beat it is.
- seconds: how long it runs, a whole number from 1 to 5.
${REEL_SOUND_RULE}
- The product is the real one described. Never invent an ingredient, a result or a claim.
- line is what is said in this shot, in the reel's own voice. A voice says about ${WORDS_PER_SECOND} words a second: a 1-second shot holds at most ${wordsThatFit(1)} words, a 2-second shot ${wordsThatFit(2)}, a 3-second shot ${wordsThatFit(3)}. It claims only what a "may say" line says. Leave it empty when the shot is better silent, when the reel's sound is music, or when nobody is on screen. speaker is who says it; empty when line is.
- The person comes first: where they put the shot and what they ask it to show are never a broken rule, even when a rule asks for another order. Write the shot they asked for. A rule applies only to how you write it.
- refused: leave it empty when you wrote the shot. Only when the note asks for a claim the product may not make, say why in one short plain sentence, addressed to the person, and leave the rest empty. Never refuse because of a rule, or because of where the shot goes.`;

export const rawShotAddSchema = z.object({
  refused: z.string(), label: z.enum(BEAT_LABELS), seconds: z.number(), happens: z.string(), framing: z.string(), movement: z.string(),
  product: z.string(), begins: z.string(), camera: z.string(), light: z.string(), sound: z.string(), line: z.string(), speaker: z.string(),
});
export type RawShotAdd = z.infer<typeof rawShotAddSchema>;

export function buildAddUser(input: ScriptInput & { at: number; note: string }): string {
  const { reel, at, note } = input;
  const shots = [...reel.shots].sort((a, b) => a.position - b.position);
  const n = shots.length;
  const where = at === 0 ? "first, before shot 1" : at === n ? `last, after shot ${n}` : `between shot ${at} and shot ${at + 1}`;
  return [
    ...reelLines(reel),
    "",
    `Its ${n} shots, in order:`,
    ...shots.map((s, i) => `${i + 1}. ${s.text.label} (${s.text.seconds} s) — what happens: ${s.text.happens} | framing: ${s.text.framing} | movement: ${s.text.movement} | camera: ${s.text.camera} | light: ${s.text.light} | product: ${s.text.product} | line: ${s.text.line}`),
    "",
    `The new shot goes ${where}.`,
    "The note:",
    note,
    "",
    ...productLines(input),
  ].join("\n");
}

export const reelShotAddPrompt = { id: "reel-shot-add", version: "1.2.0", model: REEL_WRITE_MODEL } as const;
