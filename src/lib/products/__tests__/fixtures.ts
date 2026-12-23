// Shared by the product tests: Skin's nine details and the category built from them.
import { skinFields, skinRules } from "@/lib/templates/__tests__/fixtures";
import type { TemplateCategory } from "@/lib/templates/schema";
import { emptyDetails } from "../answers";
import type { ProductDetails } from "../schema";

export { skinFields };

export const skinCategory: TemplateCategory = {
  id: "11111111-1111-4111-8111-111111111111", key: "skin", name: "Skin", active: false,
  productTypes: ["Night cream", "Face cream", "Moisturiser", "Serum", "Sunscreen", "Face wash", "Face mask", "Toner"],
  fields: skinFields, rules: skinRules, sort: 0,
};

const one = (value: string) => ({ values: [{ value, source: "you" as const }], removed: [] });
/** Details a Skin product can be saved with: one answer to each detail ideas are built from. */
export const readyDetails = (): ProductDetails => ({ ...emptyDetails(), variable: { concern: one("Dry skin"), moment_of_use: one("Morning"), who: one("Sensitive skin") } });
