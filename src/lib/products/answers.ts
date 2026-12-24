import type { ScaffoldField } from "@/lib/templates/schema";
import { PRODUCT_TYPE_FIELD_KEY } from "./constants";
import { LIMITS, NOT_FOUND, SOURCE_LABEL } from "./schema";
import type { AnswerSource, FixedAnswer, ProductDetails, ProductRead, VariableAnswer } from "./schema";

// Pure rules for a product's answers: a person's answer always wins over a new reading.
// "fixed" is a detail with one line, "variable" is a detail with a list: the stored names from
// migration 0125, never shown. A detail's tick decides which one is read; an answer sitting in the
// other group is converted once when the product opens, and again on save, which writes it to the
// right group.

type Read = Extract<ProductRead, { supported: true }>;
type Values = VariableAnswer["values"];

const norm = (s: string) => s.trim().toLowerCase();
const has = (list: string[], v: string) => list.some((x) => norm(x) === norm(v));

export function emptyDetails(): ProductDetails {
  return { fixed: {}, variable: {}, own: { name: false, productType: false }, maySay: { values: [], removed: [] } };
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
  const maySay = { values: dedupe(read.maySay.map((v) => ({ value: v.value, source: v.source }))).slice(0, LIMITS.claims), removed: [] };
  return { fixed, variable, own: { name: false, productType: false }, maySay };
}

/** A person has added, changed or removed something in this list (D683): it is theirs now. */
export function touched(row: VariableAnswer): boolean {
  return row.removed.length > 0 || row.values.some((v) => v.source === "you");
}

/**
 * One list after a new reading: what the sources now say, then the suggestions already there, then
 * the person's own values. New suggestions only top an untouched list up to three, and only where
 * `suggest` allows them (never for what a reel may say).
 */
function mergeList(row: VariableAnswer, incoming: ReadonlyArray<{ value: string; source: AnswerSource }>, max: number, suggest: boolean): VariableAnswer {
  const own = row.values.filter((v) => v.source === "you");
  const kept = row.values.filter((v) => v.source === "suggested");
  const allowed = incoming.filter((v) => !has(row.removed, v.value) && !has(own.map((o) => o.value), v.value));
  const found = allowed.filter((v) => v.source !== "suggested").map((v) => ({ value: v.value, source: v.source }));
  const values = [...dedupe([...found, ...kept]).slice(0, Math.max(0, max - own.length)), ...own];
  if (suggest && !touched(row)) {
    for (const v of allowed) {
      if (values.length >= Math.min(LIMITS.suggestTo, max)) break;
      if (v.source === "suggested" && !has(values.map((x) => x.value), v.value)) values.push({ value: v.value, source: v.source });
    }
  }
  return { values, removed: row.removed };
}

/** `current` is read through `fields` first, so an answer in the other group is not lost to a reading. */
export function mergeReading(details: ProductDetails, read: Read, fields?: readonly ScaffoldField[]): ProductDetails {
  const current = fields ? normaliseDetails(details, fields) : details;
  // An answer saved from the brand KB goes at the next reading, found again or not (D681).
  const fixed = Object.fromEntries(Object.entries(current.fixed).filter(([, a]) => a.source !== "brand_kb"));
  for (const [k, a] of Object.entries(read.fixed)) {
    const mine = current.fixed[k];
    fixed[k] = mine?.source === "you" ? { ...mine, found: a.value } : { value: a.value, source: a.source, found: a.value };
  }
  const variable = { ...current.variable };
  for (const [k, list] of Object.entries(read.variable)) {
    variable[k] = mergeList(current.variable[k] ?? { values: [], removed: [] }, list, LIMITS.values, true);
  }
  return { fixed, variable, own: current.own, maySay: mergeList(current.maySay, read.maySay, LIMITS.claims, false) };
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

/** The list without `value`, or null when it is not there. A removed value that was not the person's own is remembered, so a later reading does not bring it back. */
function without(row: VariableAnswer, value: string): VariableAnswer | null {
  const hit = row.values.find((v) => norm(v.value) === norm(value));
  if (!hit) return null;
  const values = row.values.filter((v) => v !== hit);
  const removed = hit.source === "you" || has(row.removed, hit.value) ? row.removed : [...row.removed, hit.value];
  return { values, removed };
}

export function removeValue(d: ProductDetails, key: string, value: string): ProductDetails {
  const next = d.variable[key] ? without(d.variable[key], value) : null;
  return next ? { ...d, variable: { ...d.variable, [key]: next } } : d;
}

/** One more line under "What a reel may say about it", as the person's own (D684). */
export function addClaim(d: ProductDetails, value: string): ProductDetails {
  const next = value.trim().slice(0, LIMITS.claim);
  const row = d.maySay;
  if (!next || has(row.values.map((v) => v.value), next) || row.values.length >= LIMITS.claims) return d;
  return { ...d, maySay: { values: [...row.values, { value: next, source: "you" }], removed: row.removed.filter((r) => norm(r) !== norm(next)) } };
}

export function removeClaim(d: ProductDetails, value: string): ProductDetails {
  const next = without(d.maySay, value);
  return next ? { ...d, maySay: next } : d;
}

const noLine = (): FixedAnswer => ({ value: "", source: null, found: "" });

/** The stored line, else the stored list joined with ", ". */
export function answerAsLine(d: ProductDetails, key: string): FixedAnswer {
  const line = d.fixed[key];
  if (line && (line.value.trim() || line.found.trim())) return line;
  const values = d.variable[key]?.values.filter((v) => v.value.trim()) ?? [];
  if (!values.length) return line ?? noLine();
  const sources = new Set(values.map((v) => v.source));
  return {
    value: values.map((v) => v.value.trim()).join(", ").slice(0, LIMITS.keptLine),
    source: sources.size === 1 ? values[0].source : "you",
    found: "",
  };
}

/** The stored list, else the stored line as one value. */
export function answerAsList(d: ProductDetails, key: string): VariableAnswer {
  const row = d.variable[key];
  if (row && (row.values.length || row.removed.length)) return row;
  const line = d.fixed[key];
  const value = line?.value.trim().slice(0, LIMITS.keptValue) ?? "";
  if (!line || !value) return row ?? { values: [], removed: [] };
  return { values: [{ value, source: line.source ?? "you" }], removed: [] };
}

/**
 * Converts a product's answers once, when it opens: every one of the category's details has its
 * answer in the group its tick names, and its key is left out of the other group. Keys that are
 * not among the category's details pass through where they are stored. Running it twice changes nothing.
 */
export function normaliseDetails(details: ProductDetails, fields: readonly ScaffoldField[]): ProductDetails {
  const fixed = { ...details.fixed };
  const variable = { ...details.variable };
  for (const field of fields) {
    const k = field.key;
    if (k === PRODUCT_TYPE_FIELD_KEY || !(k in details.fixed || k in details.variable)) continue;
    if (field.changes) { variable[k] = answerAsList(details, k); delete fixed[k]; }
    else { fixed[k] = answerAsLine(details, k); delete variable[k]; }
  }
  return { fixed, variable, own: details.own, maySay: details.maySay };
}

export function detailsForFields(d: ProductDetails, fields: readonly ScaffoldField[]) {
  const fixed: Array<{ field: ScaffoldField; answer: FixedAnswer }> = [];
  const variable: Array<{ field: ScaffoldField; answer: VariableAnswer }> = [];
  for (const field of fields) {
    if (field.key === PRODUCT_TYPE_FIELD_KEY) continue;
    if (field.changes) variable.push({ field, answer: answerAsList(d, field.key) });
    else fixed.push({ field, answer: answerAsLine(d, field.key) });
  }
  return { fixed, variable };
}

/** The details ideas are built from (the ones that change between ideas) that have no answer yet.
 *  A product is not saved while any is left, so nobody is sent back from the ideas step. */
export function neededForIdeas(d: ProductDetails, fields: readonly ScaffoldField[]): ScaffoldField[] {
  return fields.filter((f) => f.changes && f.key !== PRODUCT_TYPE_FIELD_KEY && answerAsList(d, f.key).values.length === 0);
}

export function sourceLabel(source: AnswerSource | null, value: string): string {
  if (!value.trim() || !source) return NOT_FOUND;
  return SOURCE_LABEL[source];
}

/**
 * Keeps only what the category asks for: each of its details (never product_type), written to the
 * group its tick names, every value trimmed and cut to what a save keeps (LIMITS.keptLine and
 * keptValue: room for an answer converted when a tick changed, so nothing typed is lost). Empty values leave a row; a line
 * the person cleared stays only while it remembers what the app first found. An answer to a detail
 * the category no longer has comes only from `stored`, never from `details` (the browser's).
 */
export function detailsForCategory(sent: ProductDetails, fields: readonly ScaffoldField[], stored?: ProductDetails): ProductDetails {
  const details = normaliseDetails(sent, fields);
  const fixed: Record<string, FixedAnswer> = {};
  const variable: Record<string, VariableAnswer> = {};
  const current = new Set<string>([PRODUCT_TYPE_FIELD_KEY]);
  for (const field of fields) {
    if (field.key === PRODUCT_TYPE_FIELD_KEY) continue;
    current.add(field.key);
    if (field.changes) {
      const row = answerAsList(details, field.key);
      const values = row.values
        .map((v) => ({ value: v.value.trim().slice(0, LIMITS.keptValue), source: v.source }))
        .filter((v) => v.value)
        .slice(0, LIMITS.values);
      const removed = row.removed.map((r) => r.trim()).filter(Boolean);
      if (values.length || removed.length || details.variable[field.key]) variable[field.key] = { values, removed };
    } else {
      const a = answerAsLine(details, field.key);
      const value = a.value.trim().slice(0, LIMITS.keptLine);
      const found = a.found.trim().slice(0, LIMITS.keptLine);
      if (value || found) fixed[field.key] = { value, source: a.source, found };
    }
  }
  if (stored) {
    for (const [k, a] of Object.entries(stored.fixed)) if (!current.has(k)) fixed[k] = a;
    for (const [k, a] of Object.entries(stored.variable)) if (!current.has(k)) variable[k] = a;
  }
  const maySay = {
    values: details.maySay.values.map((v) => ({ value: v.value.trim().slice(0, LIMITS.claim), source: v.source })).filter((v) => v.value).slice(0, LIMITS.claims),
    removed: details.maySay.removed.map((r) => r.trim()).filter(Boolean),
  };
  return { fixed, variable, own: details.own, maySay };
}
