import type { OnScreen, ScaffoldField, ShotCell, Sound, TemplateConcept } from "@/lib/templates/schema";

// The words Admin › Templates uses for a category and a concept. Pure, so the list, the cards and
// the concept form say the same thing.

export const ON_SCREEN_LABELS: Record<OnScreen, string> = { person: "Person", hands: "Hands only", none: "Nobody" };
export const SOUND_LABELS: Record<Sound, string> = { voice: "Voice", music: "Music only" };
/** What each cell of a shot is called on the concept page. */
export const CELL_LABELS: Record<ShotCell, string> = {
  begins: "How it begins", camera: "Camera", light: "Light", framing: "Framing", movement: "Movement", product: "Product in frame",
};

const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** A category's card, in two lines: "9 details · 5 rules" and "6 concepts · 4 with a video". */
export function categoryLines(c: { fields: readonly ScaffoldField[]; rules: readonly string[]; conceptCount: number; clipCount: number }): string[] {
  return [`${count(c.fields.length, "detail")} · ${rulesSummary(c.rules)}`, conceptsSummary(c.conceptCount, c.clipCount)];
}

/** "9 details · 3 change between ideas" */
export function detailsSummary(fields: ReadonlyArray<Pick<ScaffoldField, "changes">>): string {
  const changing = fields.filter((f) => f.changes).length;
  return `${count(fields.length, "detail")} · ${changing === 0 ? "none" : changing} change between ideas`;
}

/** "5 rules", "1 rule", "no rules yet" */
export function rulesSummary(rules: readonly string[]): string {
  return rules.length === 0 ? "no rules yet" : count(rules.length, "rule");
}

/** Shown under the rules once the list is long enough to dilute itself. */
export const RULES_NOTE = "A long list makes each rule count for less. Keep the ones that matter most.";

/** "6 concepts · 4 with a video" */
export function conceptsSummary(concepts: number, withVideo: number): string {
  if (concepts === 0) return "no concepts yet";
  return `${count(concepts, "concept")} · ${withVideo === 0 ? "none" : withVideo} with a video`;
}

/** "20 s · person · voice · 6 shots" */
export function conceptSummary(c: Pick<TemplateConcept, "lengthSeconds" | "onScreen" | "sound" | "beats">): string {
  return [`${c.lengthSeconds} s`, ON_SCREEN_LABELS[c.onScreen].toLowerCase(), SOUND_LABELS[c.sound].toLowerCase(), count(c.beats.length, "shot")].join(" · ");
}
