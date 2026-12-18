import type { CategoryForm, ConceptBeat, ScaffoldField, TemplateConcept } from "./schema";

// Pure helpers for a category's details and what concepts may do with them.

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
    if (f.key) return { key: f.key, name: f.name, hint: f.hint, changes: f.changes };
    const key = fieldKeyFor(f.name, taken);
    taken.push(key);
    return { key, name: f.name, hint: f.hint, changes: f.changes };
  });
}

export function moveItem<T>(list: readonly T[], from: number, to: number): T[] {
  const next = [...list];
  if (from < 0 || to < 0 || from >= next.length || to >= next.length) return next;
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}

/** The details that change between ideas (the ticked ones). */
export const angleFields = (fields: readonly ScaffoldField[]): ScaffoldField[] => fields.filter((f) => f.changes);

/** A new shot: a BODY with nothing written. */
export function emptyBeat(): ConceptBeat {
  return { label: "BODY", at: null, job: "", sample: "", begins: "", camera: "", light: "", framing: "", movement: "", product: "" };
}

/** A sentence naming the concept that still suits a product type being removed, or null. */
export function typesStillInUse(removed: readonly string[], concepts: ReadonlyArray<Pick<TemplateConcept, "name" | "productTypes">>): string | null {
  for (const c of concepts) {
    const type = c.productTypes.find((t) => removed.includes(t));
    if (type) return `${c.name} still suits ${type}. Take ${type} off the concept first.`;
  }
  return null;
}
