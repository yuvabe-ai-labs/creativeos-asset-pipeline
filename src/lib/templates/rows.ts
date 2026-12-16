import { BEAT_LABELS, type BeatLabel, type ConceptBeat, type ConceptVariable, type FieldKind, type OnScreen, type ScaffoldField, type Sound, type TemplateCategory, type TemplateConcept } from "./schema";

// template_categories / template_concepts rows (migration 0119) to the app's types. jsonb is read
// loosely: a value that is not the expected shape becomes empty, never a crash on the admin page.

export const CATEGORY_COLUMNS = "id, key, name, active, product_types, fields, sort";
export const CONCEPT_COLUMNS = "id, category_id, name, idea, clip_url, product_types, on_screen, sound, length_seconds, beats, variables, active, sort";

type Row = Record<string, unknown>;
const list = (v: unknown): Row[] => (Array.isArray(v) ? (v.filter((x) => x && typeof x === "object") as Row[]) : []);
const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
const str = (v: unknown): string => (typeof v === "string" ? v : "");

const toField = (r: Row): ScaffoldField => ({ key: str(r.key), name: str(r.name), hint: str(r.hint), kind: (r.kind === "variable" ? "variable" : "fixed") as FieldKind });
const toBeat = (r: Row): ConceptBeat => ({
  label: (BEAT_LABELS as readonly string[]).includes(str(r.label)) ? (r.label as BeatLabel) : "BODY",
  shot: str(r.shot),
  at: typeof r.at === "number" ? r.at : null,
  variables: strings(r.variables),
});
const toVariable = (r: Row): ConceptVariable => ({ key: str(r.key), example: str(r.example) });

export function toCategory(row: Row): TemplateCategory {
  return {
    id: str(row.id), key: str(row.key), name: str(row.name), active: row.active === true,
    productTypes: strings(row.product_types), fields: list(row.fields).map(toField), sort: Number(row.sort ?? 0),
  };
}

export function toConcept(row: Row): TemplateConcept {
  return {
    id: str(row.id), categoryId: str(row.category_id), name: str(row.name), idea: str(row.idea),
    clipUrl: typeof row.clip_url === "string" ? row.clip_url : null, productTypes: strings(row.product_types),
    onScreen: row.on_screen as OnScreen, sound: row.sound as Sound, lengthSeconds: Number(row.length_seconds),
    beats: list(row.beats).map(toBeat), variables: list(row.variables).map(toVariable),
    active: row.active === true, sort: Number(row.sort ?? 0),
  };
}
