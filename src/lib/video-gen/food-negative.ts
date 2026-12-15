import { showsFood } from "@/lib/scripts/visualise/panel-prompt";

// D634 — what a clip that makes, serves or eats food goes wrong with: in production, fire on a
// chapati, two spoons in one frame, a meal that kept changing, utensils in the air. Added to the
// operator's own avoid list, never instead of it.
export const FOOD_NEGATIVE =
  "food changing shape, morphing food, fire on the food, burning food, extra utensils, duplicate spoon, floating utensils, floating food, spilled food";

/** The negative prompt with FOOD_NEGATIVE added when the prompt shows food being handled, and as
 *  it was otherwise. Words it has already are not added twice. */
export function withFoodNegative(negative: string, prompt: string): string {
  if (!showsFood(prompt)) return negative;
  const have = new Set(negative.split(",").map((w) => w.trim().toLowerCase()).filter(Boolean));
  const add = FOOD_NEGATIVE.split(", ").filter((w) => !have.has(w));
  return [negative.trim(), add.join(", ")].filter(Boolean).join(", ");
}
