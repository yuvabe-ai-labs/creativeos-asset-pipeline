import type { CategoryForm, ConceptForm, ScaffoldField, TemplateCategory, TemplateConcept } from "./schema";

// Pure helpers for a category's fields and what concepts may do with them.

/** A stable key from a field's name: lower-case words joined by `_`, unique among `taken`. */
export function fieldKeyFor(name: string, taken: readonly string[]): string {
  const base = name.toLowerCase().replace(/['’]/g, "").replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 40);
  const key = /^[a-z]/.test(base) ? base : "field";
  if (!taken.includes(key)) return key;
  for (let n = 2; ; n++) {
    const next = `${key.slice(0, 40 - String(n).length - 1)}_${n}`;
    if (!taken.includes(next)) return next;
  }
}

/** Keeps the key of every field that has one (a rename never moves it) and keys the new ones. */
export function withFieldKeys(fields: CategoryForm["fields"]): ScaffoldField[] {
  const taken = fields.flatMap((f) => (f.key ? [f.key] : []));
  return fields.map((f) => {
    if (f.key) return { key: f.key, name: f.name, hint: f.hint, kind: f.kind };
    const key = fieldKeyFor(f.name, taken);
    taken.push(key);
    return { key, name: f.name, hint: f.hint, kind: f.kind };
  });
}

export function moveItem<T>(list: readonly T[], from: number, to: number): T[] {
  const next = [...list];
  if (from < 0 || to < 0 || from >= next.length || to >= next.length) return next;
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}

export const variableFields = (fields: readonly ScaffoldField[]): ScaffoldField[] => fields.filter((f) => f.kind === "variable");

/** A sentence naming the concept that still suits a product type being removed, or null. */
export function typesStillInUse(removed: readonly string[], concepts: ReadonlyArray<Pick<TemplateConcept, "name" | "productTypes">>): string | null {
  for (const c of concepts) {
    const type = c.productTypes.find((t) => removed.includes(t));
    if (type) return `${c.name} still suits ${type}. Take ${type} off the concept first.`;
  }
  return null;
}

/** A sentence naming the concept that still uses a variable being removed or made fixed, or null. */
export function variablesStillInUse(
  before: readonly ScaffoldField[],
  after: readonly ScaffoldField[],
  concepts: ReadonlyArray<Pick<TemplateConcept, "name" | "variables">>,
): string | null {
  const still = new Set(variableFields(after).map((f) => f.key));
  for (const gone of variableFields(before).filter((f) => !still.has(f.key))) {
    const c = concepts.find((x) => x.variables.some((v) => v.key === gone.key));
    if (c) return `${c.name} still uses ${gone.name}. Untick ${gone.name} on the concept first.`;
  }
  return null;
}

/** Why a concept's variables don't fit its category or its own beats, or null when they do. */
export function conceptVariableError(form: Pick<ConceptForm, "beats" | "variables">, category: Pick<TemplateCategory, "name" | "fields">): string | null {
  const byKey = new Map(category.fields.map((f) => [f.key, f]));
  for (const v of form.variables) {
    const field = byKey.get(v.key);
    if (!field) return `${category.name} has no variable called ${v.key}.`;
    if (field.kind === "fixed") return `${field.name} is a fixed detail, so a concept can't change it.`;
  }
  const used = new Set(form.variables.map((v) => v.key));
  for (const beat of form.beats) {
    const key = beat.variables.find((k) => !used.has(k));
    if (key) {
      const name = byKey.get(key)?.name ?? key;
      return `The ${beat.label} beat draws on ${name}, which this concept doesn't use. Tick ${name} or take it off the beat.`;
    }
  }
  return null;
}
