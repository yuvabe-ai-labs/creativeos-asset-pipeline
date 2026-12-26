import * as z from "zod";
import { detailsForFields } from "@/lib/products/answers";
import type { IdeasInput } from "@/lib/reels/ideas/types";

// What the model is asked when ideas are written for a reel (D701): the concept's shots, rewritten
// for one product from one angle each. It reads the concept, the product's details, what a reel
// may say about it and the category's rules, and nothing else about who sells it (D681). Pure (no
// "server-only"): the background task sends it and the tests read it. The concept comes before a
// rule (D718): what the concept fixes, its shot order above all, is never reported as a broken rule. Its answer is checked in
// src/lib/reels/ideas/clean.ts before anyone sees an idea.

export const REEL_WRITE_MODEL = "gemini-3.8-flash";

export const REEL_IDEAS_SYSTEM = `You write ideas for short product reels. A concept is a format of reel: a fixed list of shots. An idea is that same list of shots, written for one product from one angle.

For each idea:
- Keep every shot of the concept, in the same order, one entry per shot. Never add, drop or merge a shot.
- How each shot begins, its camera, its light and its job are fixed. Do not rewrite them. Write only: happens (what is seen in the shot, for this product), framing, movement, and product (how the product is in frame).
- The angle: take exactly one answer for each detail marked [angle], and only from the answers listed for it, copied as written. Return it as key and value, one entry per angle detail.
- No two ideas share the same angle. Never repeat an angle listed under "Already kept".
- place: name one place that fits the moment of use in the angle.
- For each story given, write one idea built around it, and return that story, copied exactly, as the idea's story. Every other idea has an empty story.
- Say nothing about the product that its details or its "may say" lines do not say. No invented results, ingredients or claims.
- Follow every rule listed, in what you write. The concept comes first: the order of its shots and each shot's job are never a broken rule, even when a rule asks for another order. A rule applies only to what you write inside a shot. When what you write for an idea cannot follow a rule, still write it, and set breaks to that rule's exact text. Otherwise breaks is empty.
- title: a few plain words that tell this idea apart from the others.

Write what a camera can film, in plain words. No ad copy.`;

export const rawIdeasSchema = z.object({
  ideas: z.array(z.object({
    title: z.string(),
    angle: z.array(z.object({ key: z.string(), value: z.string() })),
    place: z.string(),
    story: z.string(),
    breaks: z.string(),
    shots: z.array(z.object({ happens: z.string(), framing: z.string(), movement: z.string(), product: z.string() })),
  })),
});
export type RawIdeas = z.infer<typeof rawIdeasSchema>;

export function buildIdeasUser(input: IdeasInput): string {
  const { category, concept, product, stories, avoid, count } = input;
  const { fixed, variable } = detailsForFields(product.details, category.fields);
  const claims = product.details.maySay.values.map((v) => v.value);
  return [
    `Write ${count} ideas.`,
    "",
    `The concept: ${concept.name}`,
    `Its idea: ${concept.idea}`,
    `Camera: ${concept.cameraStory}`,
    `Feel: ${concept.feel}`,
    `On screen: ${concept.onScreen}. Sound: ${concept.sound}.`,
    "",
    `Its shots, in order (${concept.beats.length}):`,
    ...concept.beats.map((b, i) =>
      `${i + 1}. ${b.label} — job: ${b.job} | begins: ${b.begins} | camera: ${b.camera} | light: ${b.light} | in the example: framing ${b.framing}; movement ${b.movement}; product ${b.product}`),
    "",
    `The product: ${product.name} (${product.productType})`,
    ...fixed.filter((f) => f.answer.value.trim()).map((f) => `- ${f.field.name}: ${f.answer.value}`),
    ...variable.map((v) => `- ${v.field.name} [angle, key ${v.field.key}]: ${v.answer.values.map((a) => a.value).join("; ")}`),
    "",
    "What a reel may say about it:",
    ...(claims.length ? claims.map((c) => `- ${c}`) : ["- nothing: claim nothing about the product"]),
    "",
    "Rules:",
    ...category.rules.map((r) => `- ${r}`),
    ...(stories.length ? ["", "Stories, one idea each:", ...stories.map((s) => `- ${s}`)] : []),
    ...(avoid.length ? ["", "Already kept (never repeat these angles):", ...avoid.map((a) => `- ${a.map((x) => `${x.key}: ${x.value}`).join(" · ")}`)] : []),
  ].join("\n");
}

export const reelIdeasPrompt = { id: "reel-ideas", version: "1.1.0", model: REEL_WRITE_MODEL } as const;
