import type { RawCategory, RawDetails } from "@/prompts/product-read";
import type { TemplateCategory } from "@/lib/templates/schema";
import { PRODUCT_TYPE_FIELD_KEY } from "../constants";
import { LIMITS, type ProductRead } from "../schema";

// The model's reading of a product's pictures, made safe to put in the form: only a category that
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

export function cleanCategory(
  raw: RawCategory,
  categories: readonly TemplateCategory[],
): { category: TemplateCategory; productType: string; name: string } | null {
  const category = categories.find((c) => c.key === norm(raw.categoryKey) && c.active);
  if (!category) return null;
  return { category, productType: snapProductType(raw.productType, category.productTypes), name: tidy(raw.name, LIMITS.name) };
}

export function cleanProductRead(
  category: TemplateCategory,
  picked: { productType: string; name: string },
  raw: RawDetails,
): Extract<ProductRead, { supported: true }> {
  const changes = new Map(category.fields.map((f) => [f.key, f.changes]));
  const fixed: Extract<ProductRead, { supported: true }>["fixed"] = {};
  for (const a of raw.fixed) {
    if (a.key === PRODUCT_TYPE_FIELD_KEY || changes.get(a.key) !== false || fixed[a.key]) continue;
    const value = tidy(a.value, LIMITS.fixed);
    if (value) fixed[a.key] = { value, source: a.source };
  }
  const variable: Extract<ProductRead, { supported: true }>["variable"] = {};
  for (const row of raw.variable) {
    if (row.key === PRODUCT_TYPE_FIELD_KEY || changes.get(row.key) !== true) continue;
    const kept = variable[row.key] ?? [];
    const seen = new Set(kept.map((k) => norm(k.value)));
    for (const v of row.values) {
      const full = norm(v.value); // repeats are judged on the whole answer, before it is cut to the limit
      if (!full || seen.has(full)) continue;
      seen.add(full);
      kept.push({ value: tidy(v.value, LIMITS.value), source: v.source });
    }
    const limited = kept.slice(0, LIMITS.values);
    if (limited.length) variable[row.key] = limited;
  }
  return {
    supported: true, categoryId: category.id, productType: picked.productType,
    name: tidy(picked.name, LIMITS.name), fixed, variable, maySay: [],
  };
}
