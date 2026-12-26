import * as z from "zod";
import type { Reel } from "@/lib/reels/schema";
import { REEL_WRITE_MODEL } from "./reel-ideas";

// What the model is asked when a reel's script is written (D701): for each shot of a ticked idea,
// how long it runs, what is heard, and the spoken line. It reads the reel's own shots, the
// product's details, what a reel may say about it and the category's rules, and nothing else about
// who sells it (D681). Pure (no "server-only"). Its answer is checked in src/lib/reels/board/script.ts.

export const REEL_SCRIPT_SYSTEM = `You write the script of a short product reel whose shots are already decided. For each shot you write only how long it runs, what is heard, the spoken line, and who says it.

- One entry per shot, in the same order. Never add, drop or merge a shot.
- seconds: how long the shot runs. All the shots together run about 20 seconds.
- sound: what is heard under the shot (room sound, music, an action), in a few words.
- line: what is said during the shot, in plain spoken words, short enough to say in the shot's seconds. A shot may have no line: then line is empty.
- speaker: who says the line (a few words, such as "Her" or "Voice-over"). Empty when there is no line.
- A spoken line claims only what a "may say" line says, in plain words. When there are no "may say" lines, the lines describe the use and the moment, and the reel claims nothing about the product.
- Follow every rule listed, in what you write. The shots come first: never reorder them or change what happens in one to fit a rule.
- When the reel's sound is music, or nobody is on screen, no shot has a spoken line: line and speaker are empty in every entry.

No ad copy. No invented results, ingredients or claims.`;

export const rawScriptSchema = z.object({
  shots: z.array(z.object({ seconds: z.number(), sound: z.string(), line: z.string(), speaker: z.string() })),
});
export type RawScript = z.infer<typeof rawScriptSchema>;

/** `details` are the product's answers as name and value; `maySay` and `rules` are plain lines. */
export type ScriptInput = { reel: Reel; maySay: string[]; rules: string[]; details: Array<{ name: string; value: string }> };

export function buildScriptUser(input: ScriptInput): string {
  const { reel, maySay, rules, details } = input;
  const shots = [...reel.shots].sort((a, b) => a.position - b.position);
  return [
    `The reel: ${reel.title}`,
    `Concept: ${reel.conceptName}. On screen: ${reel.onScreen}. Sound: ${reel.sound}.`,
    `Place: ${reel.place}`,
    `Angle: ${reel.angle.map((a) => `${a.name}: ${a.value}`).join(" · ")}`,
    ...(reel.story ? [`Built around this story: ${reel.story}`] : []),
    "",
    `Its ${shots.length} shots, in order:`,
    ...shots.map((s, i) => `${i + 1}. ${s.text.label} — job: ${s.text.job} | what happens: ${s.text.happens} | framing: ${s.text.framing} | movement: ${s.text.movement} | product: ${s.text.product}`),
    "",
    `The product: ${reel.productName}`,
    ...details.map((d) => `- ${d.name}: ${d.value}`),
    "",
    "What the reel may say about it:",
    ...(maySay.length ? maySay.map((c) => `- ${c}`) : ["- nothing: the lines claim nothing about the product"]),
    "",
    "Rules:",
    ...rules.map((r) => `- ${r}`),
  ].join("\n");
}

export const reelScriptPrompt = { id: "reel-script", version: "1.1.0", model: REEL_WRITE_MODEL } as const;
