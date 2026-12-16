import type { OnScreen, ScaffoldField, Sound, TemplateConcept } from "@/lib/templates/schema";

// The words Admin › Templates uses for a category and a concept. Pure, so the list, the cards and
// the concept form say the same thing.

export const ON_SCREEN_LABELS: Record<OnScreen, string> = { person: "Person", hands: "Hands only", none: "Nobody" };
export const SOUND_LABELS: Record<Sound, string> = { voice: "Voice", music: "Music only" };

const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** "11 fields · 6 fixed, 5 variable · 6 concepts · 4 with a video" */
export function categorySummary(c: { fields: ScaffoldField[]; conceptCount: number; clipCount: number }): string {
  return `${fieldsSummary(c.fields)} · ${conceptsSummary(c.conceptCount, c.clipCount)}`;
}

/** "11 fields · 6 fixed, 5 variable" */
export function fieldsSummary(fields: readonly ScaffoldField[]): string {
  const fixed = fields.filter((f) => f.kind === "fixed").length;
  return `${count(fields.length, "field")} · ${fixed} fixed, ${fields.length - fixed} variable`;
}

/** "6 concepts · 4 with a video" */
export function conceptsSummary(concepts: number, withVideo: number): string {
  if (concepts === 0) return "no concepts yet";
  return `${count(concepts, "concept")} · ${withVideo === 0 ? "none" : withVideo} with a video`;
}

/** "20 s · person · voice · 6 beats" */
export function conceptSummary(c: Pick<TemplateConcept, "lengthSeconds" | "onScreen" | "sound" | "beats">): string {
  return [`${c.lengthSeconds} s`, ON_SCREEN_LABELS[c.onScreen].toLowerCase(), SOUND_LABELS[c.sound].toLowerCase(), count(c.beats.length, "beat")].join(" · ");
}

/** "Changes: Moment of use, Who" — the variables a concept's ideas change, in the concept's order. */
export function conceptChanges(c: Pick<TemplateConcept, "variables">, fields: readonly ScaffoldField[]): string {
  const names = c.variables.map((v) => fields.find((f) => f.key === v.key)?.name ?? v.key);
  return `Changes: ${names.join(", ")}`;
}
