import * as z from "zod";
import type { Reel } from "@/lib/reels/schema";
import { WORDS_PER_SECOND, wordsThatFit } from "@/lib/reels/pace";
import { REEL_LIMITS } from "@/lib/reels/constants";
import { REEL_WRITE_MODEL } from "./reel-ideas";

// What the model is asked when a reel's script is written (D701): for each shot of a ticked idea,
// how long it runs, what is heard, and the spoken line. It reads the reel's own shots, the
// product's details, what a reel may say about it and the category's rules, and nothing else about
// who sells it (D681). Pure (no "server-only"). Its answer is checked in src/lib/reels/board/script.ts.

export const REEL_SCRIPT_SYSTEM = `You write the script of a short product reel whose shots are already decided. For each shot you write only how long it runs, what is heard, the spoken line, and who says it.

- One entry per shot, in the same order. Never add, drop or merge a shot.
- seconds: how long the shot runs. All the shots together run about 20 seconds.
- sound: what is heard under the shot (room sound, music, an action), in a few words.
- line: what is said during the shot, in plain spoken words. A shot may have no line: then line is empty.
- Pace: a voice says about ${WORDS_PER_SECOND} words a second. Count the words of every line: a 1-second shot holds at most ${wordsThatFit(1)} words, a 2-second shot ${wordsThatFit(2)}, a 3-second shot ${wordsThatFit(3)}, a 4-second shot ${wordsThatFit(4)}. All the lines together hold at most ${wordsThatFit(REEL_LIMITS.seconds)} words. Never one full sentence per shot when the shots are short: leave short shots silent, or let one sentence run over neighbouring shots, a few words in each. Say less, never faster.
- speaker: who says the line (a few words, such as "Her" or "Voice-over"). Empty when there is no line.
- A spoken line claims only what a "may say" line says, in plain words. When there are no "may say" lines, the lines describe the use and the moment, and the reel claims nothing about the product.
- When the reel's story is given in one line, the spoken lines tell that story, in order, in the person's own voice. Never a list of separate facts about the product.
- Follow every rule listed, in what you write. The shots come first: never reorder them or change what happens in one to fit a rule.
- When the reel's sound is music, or nobody is on screen, no shot has a spoken line: line and speaker are empty in every entry.

No ad copy. No invented results, ingredients or claims.`;

export const rawScriptSchema = z.object({
  shots: z.array(z.object({ seconds: z.number(), sound: z.string(), line: z.string(), speaker: z.string() })),
});
export type RawScript = z.infer<typeof rawScriptSchema>;

/** `details` are the product's answers as name and value; `maySay` and `rules` are plain lines. */
export type ScriptInput = { reel: Reel; maySay: string[]; rules: string[]; details: Array<{ name: string; value: string }> };

/** The lines a reel's prompt opens with: from "The reel:" to its story lines. */
export function reelLines(reel: Reel): string[] {
  return [
    `The reel: ${reel.title}`,
    `Concept: ${reel.conceptName}. On screen: ${reel.onScreen}. Sound: ${reel.sound}.`,
    `Place: ${reel.place}`,
    `Angle: ${reel.angle.map((a) => `${a.name}: ${a.value}`).join(" · ")}`,
    ...(reel.premise ? [`Its story in one line: ${reel.premise}`] : []),
    ...(reel.story ? [`Built around this story: ${reel.story}`] : []),
  ];
}

/** The product, what the reel may say about it and the rules: from "The product:" to the last rule. */
export function productLines(input: Pick<ScriptInput, "reel" | "maySay" | "rules" | "details">): string[] {
  const { reel, maySay, rules, details } = input;
  return [
    `The product: ${reel.productName}`,
    ...details.map((d) => `- ${d.name}: ${d.value}`),
    "",
    "What the reel may say about it:",
    ...(maySay.length ? maySay.map((c) => `- ${c}`) : ["- nothing: the lines claim nothing about the product"]),
    "",
    "Rules:",
    ...rules.map((r) => `- ${r}`),
  ];
}

export function buildScriptUser(input: ScriptInput): string {
  const { reel } = input;
  const shots = [...reel.shots].sort((a, b) => a.position - b.position);
  return [
    ...reelLines(reel),
    "",
    `Its ${shots.length} shots, in order:`,
    ...shots.map((s, i) => `${i + 1}. ${s.text.label} — job: ${s.text.job} | what happens: ${s.text.happens} | framing: ${s.text.framing} | movement: ${s.text.movement} | product: ${s.text.product}`),
    "",
    ...productLines(input),
  ].join("\n");
}

/** Added to the request when the first script was too fast to say (D719): which lines, by how much. */
export function paceNote(over: Array<{ shot: number; seconds: number; words: number; fit: number }>): string {
  return [
    "",
    "Your last script was too fast to say. Write it again with fewer words. These lines were too long:",
    ...over.map((o) => `- shot ${o.shot}: ${o.words} words in ${o.seconds} s (at most ${o.fit})`),
    "Cut words or leave a shot silent. Do not make a shot longer to fit its line.",
  ].join("\n");
}

export const reelScriptPrompt = { id: "reel-script", version: "1.3.0", model: REEL_WRITE_MODEL } as const;
