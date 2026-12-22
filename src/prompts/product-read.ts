import * as z from "zod";
import { PRODUCT_READ_MODEL, PRODUCT_TYPE_FIELD_KEY } from "@/lib/products/constants";
import type { TemplateCategory } from "@/lib/templates/schema";

// What the model is asked when the app reads a product's pictures: first which category and
// product type it is (and its name), then each of that category's details. Pure (no "server-only"):
// the background task sends it and the tests read it. Answers are cleaned in
// src/lib/products/read/clean.ts before anyone sees them.

export const PRODUCT_CATEGORY_SYSTEM = `These are pictures of one physical product. Work out what it is.

What to return:
- categoryKey: which of the listed categories the product belongs to, by its key. Answer none when it belongs to none of them.
- productType: the product type from that category's list, the nearest one.
- name: the product's name as printed on the pack, without the brand name repeated twice and without the size.`;

export const PRODUCT_DETAILS_SYSTEM = `These are pictures of one product, followed by what the brand's knowledge base says. Fill in each listed detail.

- Use only what the pictures show or print and what the knowledge base says. If neither says it, leave the value empty. Never guess.
- source is pictures when the pack or a picture shows it, and brand_kb when it comes from the knowledge base.
- Put each detail marked "one answer" in the list named fixed, and each detail marked "several" in the list named variable.
- A detail marked "one answer" gets one short line.
- A detail marked "several" gets every separate value the sources support, each a phrase of a few words, each of which could carry a different reel.
- Claims the knowledge base forbids go under the detail about what can't be claimed, never into the others.`;

const source = z.enum(["page", "pictures", "suggested"]);

export const rawCategorySchema = z.object({ categoryKey: z.string(), productType: z.string(), name: z.string() });
export type RawCategory = z.infer<typeof rawCategorySchema>;

export const rawDetailsSchema = z.object({
  fixed: z.array(z.object({ key: z.string(), value: z.string(), source })),
  variable: z.array(z.object({ key: z.string(), values: z.array(z.object({ value: z.string(), source })) })),
});
export type RawDetails = z.infer<typeof rawDetailsSchema>;

export function buildCategoryUser(categories: ReadonlyArray<Pick<TemplateCategory, "key" | "name" | "productTypes">>): string {
  return [
    "The categories (key — name: product types):",
    ...categories.map((c) => `- ${c.key} — ${c.name}: ${c.productTypes.join(", ")}`),
    "- none — the product belongs to none of these",
  ].join("\n");
}

/** Every detail of the category but the product type (the app already has it). */
export function buildDetailsUser(category: Pick<TemplateCategory, "name" | "fields">, productType: string, kbText: string): string {
  return [
    `Category: ${category.name}`,
    `Product type: ${productType}`,
    "",
    "The details to fill in (key — name (how many answers): what it holds):",
    ...category.fields
      .filter((f) => f.key !== PRODUCT_TYPE_FIELD_KEY)
      .map((f) => `- ${f.key} — ${f.name} (${f.changes ? "several" : "one answer"}): ${f.hint}`),
    "",
    "What the brand's knowledge base says:",
    kbText.trim() || "The brand has no knowledge base yet.",
  ].join("\n");
}

export const productReadPrompt = { id: "product-read", version: "1.0.0", model: PRODUCT_READ_MODEL } as const;
