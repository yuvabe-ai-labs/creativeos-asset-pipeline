import type { RawCategory, RawDetails } from "@/prompts/product-read";
import type { TemplateCategory } from "@/lib/templates/schema";
import { PRODUCT_TYPE_FIELD_KEY } from "../constants";
import { LIMITS, type ProductRead, type ReadSource } from "../schema";

type Read = Extract<ProductRead, { supported: true }>;

// The model's reading of a product's page and pictures, made safe to put in the form: only a category that
// is switched on, a product type from its list, only the category's own details, one answer or several by its tick, and everything inside the limits. An empty answer stays out (the app never invents one).

const tidy = (s: string, max: number) => s.trim().slice(0, max);
const norm = (s: string) => s.trim().toLowerCase();

function snapProductType(given: string, list: readonly string[]): string {
  const g = norm(given);
  if (g) {
    const exact = list.find((t) => norm(t) === g);
    if (exact) return exact;
    const near = list.find((t) => g.includes(norm(t)) || norm(t).includes(g));
    if (near) return near;
  }
  return list[0] ?? "";
}

/** What the reading took the product to be, as it is said back to the person: one short phrase,
 *  without quotes or a full stop. Empty when the model gave none. */
export const cleanKind = (kind: string | undefined): string => tidy((kind ?? "").replace(/["“”]/g, "").replace(/\s+/g, " ").replace(/[.\s]+$/, ""), LIMITS.kind);

export function cleanCategory(
  raw: RawCategory,
  categories: readonly TemplateCategory[],
): { category: TemplateCategory; productType: string; name: string } | null {
  const category = categories.find((c) => c.key === norm(raw.categoryKey) && c.active);
  if (!category) return null;
  return { category, productType: snapProductType(raw.productType, category.productTypes), name: tidy(raw.name, LIMITS.name) };
}

/** Letters, digits and % only, lower-cased, one space between words: how a quote and a page are
 *  compared. A link's address is not among the page's words ("[dark spots](https://…)" reads as
 *  "dark spots"), and "2 %" is "2%". */
const plain = (text: string) => text.toLowerCase().replace(/\]\([^)\s]*\)/g, " ").replace(/[^\p{L}\p{M}\p{N}%]+/gu, " ").replace(/ %/g, "%").trim();

/** Whether `quote` really is on the page (D684): the same words in the same order, whatever the
 *  case, punctuation or line breaks. An empty quote, or no page, is never on it. */
export function quoteOnPage(quote: string, pageText: string | null): boolean {
  const q = plain(quote);
  return q !== "" && pageText !== null && plain(pageText).includes(q);
}

const RANK = { page: 0, pictures: 1, suggested: 2 } as const;

export function cleanProductRead(
  category: TemplateCategory,
  picked: { productType: string; name: string },
  raw: RawDetails,
  pageText: string | null,
): Read {
  const fields = new Map(category.fields.map((f) => [f.key, f]));
  /** A page answer needs its words on the page; a suggestion needs the detail's tick. */
  const stands = (key: string, a: { source: ReadSource; quote: string }) =>
    a.source === "page" ? quoteOnPage(a.quote, pageText) : a.source === "suggested" ? fields.get(key)?.suggest === true : true;
  const bySource = <T extends { source: ReadSource }>(list: T[]) => [...list].sort((x, y) => RANK[x.source] - RANK[y.source]);

  const fixed: Read["fixed"] = {};
  for (const a of bySource(raw.fixed)) {
    if (a.key === PRODUCT_TYPE_FIELD_KEY || fields.get(a.key)?.changes !== false || fixed[a.key] || !stands(a.key, a)) continue;
    const value = tidy(a.value, LIMITS.fixed);
    if (value) fixed[a.key] = { value, source: a.source };
  }
  const variable: Read["variable"] = {};
  for (const row of raw.variable) {
    if (row.key === PRODUCT_TYPE_FIELD_KEY || fields.get(row.key)?.changes !== true) continue;
    const kept = variable[row.key] ?? [];
    const seen = new Set(kept.map((k) => norm(k.value)));
    for (const v of bySource(row.values)) {
      const full = norm(v.value); // repeats are judged on the whole answer, before it is cut to the limit
      if (!full || seen.has(full) || !stands(row.key, v)) continue;
      if (v.source === "suggested" && kept.length >= LIMITS.suggestTo) continue; // suggestions only top a list up
      seen.add(full);
      kept.push({ value: tidy(v.value, LIMITS.value), source: v.source });
    }
    const limited = kept.slice(0, LIMITS.values);
    if (limited.length) variable[row.key] = limited;
  }
  const maySay: Read["maySay"] = [];
  const said = new Set<string>();
  for (const c of bySource(raw.maySay)) {
    const full = norm(c.claim);
    if (!full || said.has(full) || (c.source === "page" && !quoteOnPage(c.quote, pageText))) continue;
    said.add(full);
    maySay.push({ value: tidy(c.claim, LIMITS.claim), source: c.source });
  }
  return {
    supported: true, categoryId: category.id, productType: picked.productType,
    name: tidy(picked.name, LIMITS.name), fixed, variable, maySay: maySay.slice(0, LIMITS.claims),
  };
}
