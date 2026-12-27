import { answerAsList } from "@/lib/products/answers";
import { angleFields } from "@/lib/templates/fields";
import type { RawIdeas } from "@/prompts/reel-ideas";
import type { AngleAnswer, IdeaShot, ReelIdea } from "../schema";
import type { IdeasInput } from "./types";

// What is kept of the model's ideas (D701). An idea is shown only when it is a true rewrite of the
// concept for this product: every shot, an angle made of the product's own answers, and no angle
// used twice. Anything else is dropped, never shown as written.

const TITLE_MAX = 80;
const PREMISE_MAX = 300;
const norm = (s: string) => s.trim().toLowerCase();
const signature = (angle: AngleAnswer[]) => angle.map((a) => `${a.key}=${norm(a.value)}`).sort().join("|");

type RawIdea = RawIdeas["ideas"][number];

/** The idea's angle in the category's order and the product's own spelling, or null when any part is not one of its answers. */
function angleOf(raw: RawIdea, input: IdeasInput): AngleAnswer[] | null {
  const angle: AngleAnswer[] = [];
  for (const field of angleFields(input.category.fields)) {
    const said = raw.angle.find((a) => a.key === field.key)?.value;
    const answer = said === undefined ? undefined : answerAsList(input.product.details, field.key).values.find((v) => norm(v.value) === norm(said));
    if (!answer) return null;
    angle.push({ key: field.key, name: field.name, value: answer.value });
  }
  return angle;
}

/** What the model writes when an idea breaks nothing, besides leaving the cell empty. */
const NO_RULE = new Set(["", "none", "no", "n/a", "na", "nothing", "-"]);

/** The category rule an idea breaks, in the rule's own words; null when it breaks none. Undefined
 *  when the model says it breaks something that is not one of the rules (even cut short or
 *  reworded): such an idea is dropped, never shown as one that can be made. */
function ruleBroken(said: string, rules: readonly string[]): string | null | undefined {
  const text = norm(said).replace(/[.!]+$/, "");
  if (NO_RULE.has(text)) return null;
  return rules.find((r) => norm(r) === norm(said)) ?? rules.find((r) => text.length >= 12 && norm(r).includes(text)) ?? undefined;
}

export function cleanIdeas(raw: RawIdeas, input: IdeasInput, newId: () => string): ReelIdea[] {
  const { concept, category } = input;
  const used = new Set(input.avoid.map(signature));
  const storiesLeft = [...input.stories];
  const withStory: ReelIdea[] = [];
  const plain: ReelIdea[] = [];
  for (const idea of raw.ideas) {
    if (idea.shots.length !== concept.beats.length) continue;
    const angle = angleOf(idea, input);
    if (!angle) continue;
    const breaks = ruleBroken(idea.breaks, category.rules);
    if (breaks === undefined) continue;
    const key = signature(angle);
    if (used.has(key)) continue;
    used.add(key);
    const storyAt = storiesLeft.findIndex((s) => norm(s) === norm(idea.story));
    const story = idea.story.trim() && storyAt >= 0 ? storiesLeft.splice(storyAt, 1)[0] : null;
    const shots: IdeaShot[] = concept.beats.map((b, i) => ({
      label: b.label, job: b.job, begins: b.begins, camera: b.camera, light: b.light,
      happens: idea.shots[i].happens.trim(),
      framing: idea.shots[i].framing.trim() || b.framing,
      movement: idea.shots[i].movement.trim() || b.movement,
      product: idea.shots[i].product.trim() || b.product,
    }));
    const cleaned: ReelIdea = {
      id: newId(), title: (idea.title.trim() || angle.map((a) => a.value).join(", ")).slice(0, TITLE_MAX),
      premise: idea.premise.trim().slice(0, PREMISE_MAX), angle, place: idea.place.trim(), story,
      breaks, shots,
    };
    (story ? withStory : plain).push(cleaned);
  }
  return [...withStory, ...plain].slice(0, input.count);
}
