import * as z from "zod";
import { detailsForFields } from "@/lib/products/answers";
import type { IdeasInput } from "@/lib/reels/ideas/types";

// What the model is asked when ideas are written for a reel (D701): the concept's shots, rewritten
// for one product from one angle each. It reads the concept, the product's details, what a reel
// may say about it and the category's rules, and nothing else about who sells it (D681). Pure (no
// "server-only"): the background task sends it and the tests read it. The concept comes before a
// rule (D718): what the concept fixes, its shot order above all, is never reported as a broken rule.
// The ending pays off the opening (D722): the change is in what the person does, never an invented result.
// Each shot is written for how this product is really used, not the example's product (D748).
// A shot that says what happens is done the same in every reel, and the concept's ending wins over
// the idea's own closing action (D752).
// An idea is a small story (D720): one person, a want and what is in the way, said in one sentence. Its answer is checked in
// src/lib/reels/ideas/clean.ts before anyone sees an idea.

export const REEL_WRITE_MODEL = "gemini-3.8-flash";

export const REEL_IDEAS_SYSTEM = `You write ideas for short product reels. A concept is a format of reel: a fixed list of shots. An idea is that same list of shots, written for one product from one angle.

Every idea is a small story about one person, told in pictures. Its story:
- One person in one moment: a specific person, at a specific time, in a specific place, about to do a specific thing. Take them from the angle. Never a group, never "people who".
- The person wants something, and something is in the way. The concern in the angle is what is in the way.
- premise: the whole idea in one sentence built on "but" and "so": what the person wants, but what is in the way, so how it turns out with the product. The part after "so" never stops at using the product: it ends on what the person now does or how they now carry themselves. Write it before the shots; every shot serves it. It claims only what the product's details or a "may say" line say.
- The product is the answer, not the opening. Wherever a shot's job allows it, the trouble is seen before the product answers it.
- One promise: the single thing the product does that answers this person's trouble. Leave the rest of what it does out of the idea.
- A change that can be seen: the last shots look different from the first, in the person's face, their ease, or what they do next.
- Show a feeling with a look or a gesture. Never with a caption or a statement.
- Each shot moves the story on. When the concept's shots repeat an action, give each one a different moment of the story.
- End on the result in the person's life: what they now do or how they now look, not a feature of the product.
- The last shot pays off the first, with one small action. Within its job, what happens in it shows the person after: one simple thing they now do, or no longer do, because the trouble is answered (she turns away from the mirror without a second look, leaves the concealer unopened, picks up her bag). A last shot that only shows the product, or the person smiling beside it, is not an ending.
- Keep it simple enough to film in one take: the same person, the same place, the same clothes, one gesture a camera catches in a few seconds. No new place, no new people, no time passing, no second scene.
- When the trouble is something seen on the person or the thing (marks on skin, a stain, frizz), the product does not make it vanish inside the reel, unless a "may say" line says it works that fast. The change is then in the person, never in the mark: they stop hiding it or fussing over it. Never open on a trouble the ending leaves exactly as it was, with the person exactly as they were.
- Be specific: a real time of day, a real place, a real thing the person is about to do. "The auto ride to work", never "daily wear".
- The story is told through the concept's shots as they happen. Choose a person, a want and a trouble that those actions can tell. Where a story rule above and a shot's "what happens" disagree, the shot wins.
When nobody is on screen, the same story is told through the hands, the place and the product.

For each idea:
- Keep every shot of the concept, in the same order, one entry per shot. Never add, drop or merge a shot.
- How each shot begins, its camera, its light and its job are fixed. Do not rewrite them. Write only: happens (what is seen in the shot, for this product), framing, movement, and product (how the product is in frame).
- When a shot comes with "what happens", that is the shot. Write happens as that same action for this product: the same thing done the same way, the same look and where the eyes go, the same place in the story. Change only the person, the place and the product, and what this product's real use needs. Apart from that, add no action the line does not have, and leave none out. Two sentences at most: a shot runs a second or two.
- The concept's ending wins. When the last shot comes with "what happens", end the reel as it says and add no closing action of your own. The closing action asked for above is only for a last shot that comes without one.
- The concept's example was filmed with another product. A shot's "what happens" was written from that example too: keep its action, its look and its place in the story, never the example's kind of product, its pack or its way of using it. Write every shot for how this product is really used: what kind of product it is decides what is done with it. A product that is washed off is wetted, worked in and rinsed off, never left on the skin; a product that stays on is applied and left. Read a shot's job for its place in the story (the opening, a step of the use, the result), and fill it with this product's own step when the job's words describe the example's product. Never carry over a word of the example that names another kind of product (a cream, a serum, a spray) or a way of using it that this product does not have.
- The angle: take exactly one answer for each detail marked [angle], and only from the answers listed for it, copied as written. Return it as key and value, one entry per angle detail.
- No two ideas share the same angle. Never repeat an angle listed under "Already kept".
- place: name one place that fits the moment of use in the angle and has what the product's use needs (water and a basin for a product that is rinsed off).
- For each story given, write one idea built around it, and return that story, copied exactly, as the idea's story. Every other idea has an empty story.
- Say nothing about the product that its details or its "may say" lines do not say. No invented results, ingredients or claims.
- Follow every rule listed, in what you write. The concept comes first: the order of its shots and each shot's job are never a broken rule, even when a rule asks for another order. A rule applies only to what you write inside a shot. When what you write for an idea cannot follow a rule, still write it, and set breaks to that rule's exact text. Otherwise breaks is empty.
- title: a few plain words that name this idea's story and tell it apart from the others. Not a list of what the product does.

Write what a camera can film, in plain words. No ad copy.`;

export const rawIdeasSchema = z.object({
  ideas: z.array(z.object({
    title: z.string(),
    premise: z.string(),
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
      `${i + 1}. ${b.label} — job: ${b.job}${b.happens ? ` | what happens: ${b.happens}` : ""} | begins: ${b.begins} | camera: ${b.camera} | light: ${b.light} | in the example, filmed with another product: framing ${b.framing}; movement ${b.movement}; product ${b.product}`),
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

export const reelIdeasPrompt = { id: "reel-ideas", version: "1.5.1", model: REEL_WRITE_MODEL } as const;
