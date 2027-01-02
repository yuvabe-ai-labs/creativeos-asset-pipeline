import { BEAT_LABELS, FILMED_CELLS, KEPT_CELLS, type BeatLabel, type ConceptBeat, type ConceptSource, type ShotCell, type OnScreen, type ScaffoldField, type Sound, type TemplateCategory, type TemplateConcept } from "./schema";

// template_categories / template_concepts rows (migrations 0119, 0124) to the app's types. jsonb is read
// loosely: a value that is not the expected shape becomes empty, never a crash on the admin page.

export const CATEGORY_COLUMNS = "id, key, name, active, product_types, fields, rules, sort";
export const CONCEPT_COLUMNS = "id, category_id, name, idea, camera_story, feel, clip_url, source, product_types, on_screen, sound, length_seconds, beats, left_out, active, sort";

type Row = Record<string, unknown>;
const list = (v: unknown): Row[] => (Array.isArray(v) ? (v.filter((x) => x && typeof x === "object") as Row[]) : []);
const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
const str = (v: unknown): string => (typeof v === "string" ? v : "");

// An old row has `kind` instead of `changes`: "variable" is the tick.
const toField = (r: Row): ScaffoldField => ({ key: str(r.key), name: str(r.name), hint: str(r.hint), changes: r.changes === true || (r.changes === undefined && r.kind === "variable"), suggest: r.suggest === true });
const toBeat = (r: Row): ConceptBeat => ({
  label: (BEAT_LABELS as readonly string[]).includes(str(r.label)) ? (r.label as BeatLabel) : "BODY",
  at: typeof r.at === "number" ? r.at : null,
  job: str(r.job),
  happens: str(r.happens),
  sample: str(r.sample),
  ...(Object.fromEntries([...KEPT_CELLS, ...FILMED_CELLS].map((k) => [k, str(r[k])])) as Record<ShotCell, string>),
});
const toSource = (v: unknown): ConceptSource | null => {
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const r = v as Row;
  return { url: str(r.url), by: str(r.by), title: str(r.title), description: str(r.description) };
};

export function toCategory(row: Row): TemplateCategory {
  return {
    id: str(row.id), key: str(row.key), name: str(row.name), active: row.active === true,
    productTypes: strings(row.product_types), fields: list(row.fields).map(toField), rules: strings(row.rules), sort: Number(row.sort ?? 0),
  };
}

export function toConcept(row: Row): TemplateConcept {
  return {
    id: str(row.id), categoryId: str(row.category_id), name: str(row.name), idea: str(row.idea), cameraStory: str(row.camera_story), feel: str(row.feel),
    clipUrl: typeof row.clip_url === "string" ? row.clip_url : null, source: toSource(row.source), productTypes: strings(row.product_types),
    onScreen: row.on_screen as OnScreen, sound: row.sound as Sound, lengthSeconds: Number(row.length_seconds),
    beats: list(row.beats).map(toBeat), leftOut: strings(row.left_out),
    active: row.active === true, sort: Number(row.sort ?? 0),
  };
}
