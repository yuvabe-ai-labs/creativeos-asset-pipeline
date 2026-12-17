import type { ScaffoldField } from "@/lib/templates/schema";
import { PRODUCT_TYPE_FIELD_KEY } from "./constants";
import { LIMITS, NOT_FOUND, SOURCE_LABEL } from "./schema";
import type { AnswerSource, FixedAnswer, ProductDetails, ProductRead, VariableAnswer } from "./schema";

// Pure rules for a product's answers: a person's answer always wins over a new reading.

type Read = Extract<ProductRead, { supported: true }>;
type Values = VariableAnswer["values"];

const norm = (s: string) => s.trim().toLowerCase();
const has = (list: string[], v: string) => list.some((x) => norm(x) === norm(v));

export function emptyDetails(): ProductDetails {
  return { fixed: {}, variable: {}, own: { name: false, productType: false } };
}

function dedupe(values: Values): Values {
  const out: Values = [];
  for (const v of values) if (!out.some((o) => norm(o.value) === norm(v.value))) out.push(v);
  return out;
}

export function detailsFromRead(read: Read): ProductDetails {
  const fixed: Record<string, FixedAnswer> = {};
  for (const [k, a] of Object.entries(read.fixed)) fixed[k] = { value: a.value, source: a.source, found: a.value };
  const variable: Record<string, VariableAnswer> = {};
  for (const [k, list] of Object.entries(read.variable)) {
    variable[k] = { values: dedupe(list.map((v) => ({ value: v.value, source: v.source }))).slice(0, LIMITS.values), removed: [] };
  }
  return { fixed, variable, own: { name: false, productType: false } };
}

export function mergeReading(current: ProductDetails, read: Read): ProductDetails {
  const fixed = { ...current.fixed };
  for (const [k, a] of Object.entries(read.fixed)) {
    const mine = current.fixed[k];
    fixed[k] = mine?.source === "you" ? { ...mine, found: a.value } : { value: a.value, source: a.source, found: a.value };
  }
  const variable = { ...current.variable };
  for (const [k, list] of Object.entries(read.variable)) {
    const row = current.variable[k] ?? { values: [], removed: [] };
    const own = row.values.filter((v) => v.source === "you");
    const fresh = dedupe(list.filter((v) => !has(row.removed, v.value) && !has(own.map((o) => o.value), v.value)).map((v) => ({ value: v.value, source: v.source })))
      .slice(0, Math.max(0, LIMITS.values - own.length));
    const merged = [...fresh, ...own];
    variable[k] = { values: merged, removed: row.removed };
  }
  return { fixed, variable, own: current.own };
}

export function setFixed(d: ProductDetails, key: string, value: string): ProductDetails {
  const next = value.trim().slice(0, LIMITS.fixed);
  const prev = d.fixed[key];
  if (prev && prev.value === next) return d;
  return { ...d, fixed: { ...d.fixed, [key]: { value: next, source: "you", found: prev?.found ?? "" } } };
}

export function addValue(d: ProductDetails, key: string, value: string): ProductDetails {
  const next = value.trim().slice(0, LIMITS.value);
  if (!next) return d;
  const row = d.variable[key] ?? { values: [], removed: [] };
  if (row.values.some((v) => norm(v.value) === norm(next)) || row.values.length >= LIMITS.values) return d;
  return {
    ...d,
    variable: {
      ...d.variable,
      [key]: { values: [...row.values, { value: next, source: "you" }], removed: row.removed.filter((r) => norm(r) !== norm(next)) },
    },
  };
}

export function removeValue(d: ProductDetails, key: string, value: string): ProductDetails {
  const row = d.variable[key];
  if (!row) return d;
  const hit = row.values.find((v) => norm(v.value) === norm(value));
  if (!hit) return d;
  const values = row.values.filter((v) => v !== hit);
  const removed = hit.source === "you" || has(row.removed, hit.value) ? row.removed : [...row.removed, hit.value];
  return { ...d, variable: { ...d.variable, [key]: { values, removed } } };
}

export function detailsForFields(d: ProductDetails, fields: readonly ScaffoldField[]) {
  const fixed: Array<{ field: ScaffoldField; answer: FixedAnswer }> = [];
  const variable: Array<{ field: ScaffoldField; answer: VariableAnswer }> = [];
  for (const field of fields) {
    if (field.key === PRODUCT_TYPE_FIELD_KEY) continue;
    if (field.kind === "fixed") fixed.push({ field, answer: d.fixed[field.key] ?? { value: "", source: null, found: "" } });
    else variable.push({ field, answer: d.variable[field.key] ?? { values: [], removed: [] } });
  }
  return { fixed, variable };
}

export function sourceLabel(source: AnswerSource | null, value: string): string {
  if (!value.trim() || !source) return NOT_FOUND;
  return SOURCE_LABEL[source];
}

/**
 * Keeps only what the category asks for: a key that is one of its fields, of the right kind (never
 * product_type), every value trimmed and cut to its limit. Empty values leave a row; a fixed answer
 * the person cleared stays only while it remembers what the app first found.
 */
export function detailsForCategory(details: ProductDetails, fields: readonly ScaffoldField[]): ProductDetails {
  const fixed: Record<string, FixedAnswer> = {};
  const variable: Record<string, VariableAnswer> = {};
  for (const field of fields) {
    if (field.key === PRODUCT_TYPE_FIELD_KEY) continue;
    if (field.kind === "fixed") {
      const a = details.fixed[field.key];
      if (!a) continue;
      const value = a.value.trim().slice(0, LIMITS.fixed);
      const found = a.found.trim().slice(0, LIMITS.fixed);
      if (value || found) fixed[field.key] = { value, source: a.source, found };
    } else {
      const row = details.variable[field.key];
      if (!row) continue;
      const values = row.values
        .map((v) => ({ value: v.value.trim().slice(0, LIMITS.value), source: v.source }))
        .filter((v) => v.value)
        .slice(0, LIMITS.values);
      const removed = row.removed.map((r) => r.trim()).filter(Boolean);
      variable[field.key] = { values, removed };
    }
  }
  return { fixed, variable, own: details.own };
}
