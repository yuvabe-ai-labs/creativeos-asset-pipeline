// Shared by the product tests: Skin's nine details and the category built from them.
import { skinFields, skinRules } from "@/lib/templates/__tests__/fixtures";
import type { TemplateCategory } from "@/lib/templates/schema";

export { skinFields };

export const skinCategory: TemplateCategory = {
  id: "11111111-1111-4111-8111-111111111111", key: "skin", name: "Skin", active: false,
  productTypes: ["Night cream", "Face cream", "Moisturiser", "Serum", "Sunscreen", "Face wash", "Face mask", "Toner"],
  fields: skinFields, rules: skinRules, sort: 0,
};
