import * as z from "zod";
import { PRODUCT_READ_MODEL, PRODUCT_TYPE_FIELD_KEY } from "@/lib/products/constants";
import type { TemplateCategory } from "@/lib/templates/schema";

// What the model is asked when the app reads a product (D681): first which category and product type
// it is (and its name), then each of that category's details and what a reel may say about it. The
// sources are the product's page, when there is one, and its pictures. Pure (no "server-only"): the
// background task sends it and the tests read it. Answers are cleaned, and every page answer is
// checked against the page's words, in src/lib/products/read/clean.ts before anyone sees them.

export const PRODUCT_CATEGORY_SYSTEM = `These are pictures of one physical product, and when there is one, the text of its page on a shop or the brand's site. Work out what it is.

What to return:
- kind: what the product is, in two or three plain lower-case words, as a shopper would say it. Always give it, also when categoryKey is none.
- categoryKey: which of the listed categories the product belongs to, by its key. Answer none when it belongs to none of them.
- productType: the product type from that category's list, the nearest one.
- name: the product's name as printed on the pack, without the brand name repeated twice and without the size. When the page's text is given, take the name from it, without the size and without the shop's selling phrases.`;

export const PRODUCT_DETAILS_SYSTEM = `These are pictures of one product, and when there is one, the text of its page on a shop or the brand's site. Fill in each listed detail.

- Use only what the page says and what the pictures show or print. Where both say something, use the page.
- source is page when the page says it, pictures when a pack or a picture shows it.
- For source page, quote is the words from the page that support the answer, copied exactly, at most 15 words. For any other source, quote is empty.
- A detail that describes the product or what it does must come from a source. If no source says it, leave it out. Never guess.
- Put each detail marked "one answer" in the list named fixed, and each marked "several" in the list named variable. You may give one answer per source for a "one answer" detail.
- A "one answer" detail gets one short line. A "several" detail gets every separate value the sources support, each a phrase of a few words.
- Only a detail marked "may be suggested" can be suggested: it sets a scene and promises nothing about the product. For each of these, after what the sources give, add up to three values that fit this product and the people it is for, each with source suggested. A suggested "who" is a kind of person, never a skin or body concern. A suggested shot shows only what a camera can film: the pack, the texture, the product being used. Never a result on the skin or body.
- maySay: every separate thing the page or the pack claims the product does or is, each one short plain line, with its source and, for the page, its quote. Never suggest one.
- Ignore offers, prices, delivery, reviews, other products and the shop's menus.`;

const readSource = z.enum(["page", "pictures", "suggested"]);

export const rawCategorySchema = z.object({ kind: z.string(), categoryKey: z.string(), productType: z.string(), name: z.string() });
export type RawCategory = z.infer<typeof rawCategorySchema>;

export const rawDetailsSchema = z.object({
  fixed: z.array(z.object({ key: z.string(), value: z.string(), source: readSource, quote: z.string() })),
  variable: z.array(z.object({ key: z.string(), values: z.array(z.object({ value: z.string(), source: readSource, quote: z.string() })) })),
  maySay: z.array(z.object({ claim: z.string(), source: z.enum(["page", "pictures"]), quote: z.string() })),
});
export type RawDetails = z.infer<typeof rawDetailsSchema>;

/** The page's text as the last block of a user message; nothing when there is no page. */
const pageBlock = (pageText: string | null): string[] => (pageText?.trim() ? ["", `The page:\n${pageText.trim()}`] : []);

export function buildCategoryUser(categories: ReadonlyArray<Pick<TemplateCategory, "key" | "name" | "productTypes">>, pageText: string | null): string {
  return [
    "The categories (key — name: product types):",
    ...categories.map((c) => `- ${c.key} — ${c.name}: ${c.productTypes.join(", ")}`),
    "- none — the product belongs to none of these",
    ...pageBlock(pageText),
  ].join("\n");
}

/** Every detail of the category but the product type (the app already has it). */
export function buildDetailsUser(category: Pick<TemplateCategory, "name" | "fields">, productType: string, pageText: string | null): string {
  return [
    `Category: ${category.name}`,
    `Product type: ${productType}`,
    "",
    "The details to fill in (key — name (how many answers): what it holds):",
    ...category.fields
      .filter((f) => f.key !== PRODUCT_TYPE_FIELD_KEY)
      .map((f) => `- ${f.key} — ${f.name} (${f.changes ? "several" : "one answer"})${f.suggest ? " [may be suggested]" : ""}: ${f.hint}`),
    ...pageBlock(pageText),
  ].join("\n");
}

export const productReadPrompt = { id: "product-read", version: "2.1.0", model: PRODUCT_READ_MODEL } as const;
