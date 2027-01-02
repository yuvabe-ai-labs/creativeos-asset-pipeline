import * as z from "zod";

// Reel templates (spec 2026-12-09-template-reels-design.md §4, §5, §9). A category asks the same
// details about every product; a concept is a format of reel that changes some of them.

export const ON_SCREEN = ["person", "hands", "none"] as const;
export type OnScreen = (typeof ON_SCREEN)[number];
export const SOUND = ["voice", "music"] as const;
export type Sound = (typeof SOUND)[number];
/** The only labels a beat can have (D661); a label may repeat within a concept. */
export const BEAT_LABELS = ["HOOK", "INTRO", "STORY", "STEP", "BODY", "PAYOFF", "OUTRO"] as const;
export type BeatLabel = (typeof BEAT_LABELS)[number];

/** One product detail. `key` never changes once saved: products store answers under it.
 *  `changes` is the tick: the detail changes between ideas (the angle), rather than staying the same in every idea.
 *  `suggest` is the second tick (D683): when a product's sources say nothing, the app may suggest an answer.
 *  Only for details that set a scene; a fact is found or not found. */
export type ScaffoldField = { key: string; name: string; hint: string; changes: boolean; suggest: boolean };

/** The shot sheet's cells. Kept cells stay the same in every reel; filmed cells are filmed again for each product. */
export const KEPT_CELLS = ["begins", "camera", "light"] as const;
export const FILMED_CELLS = ["framing", "movement", "product"] as const;
export type ShotCell = (typeof KEPT_CELLS)[number] | (typeof FILMED_CELLS)[number];

/** `at` is seconds into the concept's video, to one decimal; null when it has no video.
 *  `happens` is what is seen in the shot, written without the sample's product: every reel does the
 *  same with its own. Empty on a concept saved before it existed. */
export type ConceptBeat = { label: BeatLabel; at: number | null; job: string; happens: string; sample: string } & Record<ShotCell, string>;
/** What the app measured in a video: cuts in seconds, to one decimal, ascending. */
export type VideoMeasure = { lengthSeconds: number; cuts: number[] };
/** Where a concept's video came from. */
export type ConceptSource = { url: string; by: string; title: string; description: string };

export type TemplateCategory = {
  id: string; key: string; name: string; active: boolean; productTypes: string[]; fields: ScaffoldField[]; rules: string[]; sort: number;
};
export type TemplateConcept = {
  id: string; categoryId: string; name: string; idea: string; cameraStory: string; feel: string; clipUrl: string | null;
  source: ConceptSource | null; productTypes: string[]; onScreen: OnScreen; sound: Sound; lengthSeconds: number;
  beats: ConceptBeat[]; leftOut: string[]; active: boolean; sort: number;
};

export const LIMITS = {
  categoryName: 60, productType: 40, productTypes: 40, fieldName: 40, fieldHint: 160, fields: 30,
  rule: 240, rules: 100, rulesNoteAfter: 8, conceptName: 60, idea: 200, cameraStory: 800, feel: 500, job: 200, cell: 300, happens: 600,
  beats: 12, leftOut: 12, leftOutItem: 120, sourceTitle: 300, sourceDescription: 2000, sourceBy: 120,
  minSeconds: 5, maxSeconds: 60,
} as const;

const LENGTH = "A concept runs 5 to 60 seconds.";
const text = (max: number, empty: string) => z.string().trim().min(1, empty).max(max, `Keep it under ${max} characters.`);
const productTypes = z.array(text(LIMITS.productType, "A product type needs a name.")).max(LIMITS.productTypes, "That is too many product types.");

export const NewCategorySchema = z.object({ name: text(LIMITS.categoryName, "Give the category a name.") });

const FieldSchema = z.object({
  key: z.string().optional(),
  name: text(LIMITS.fieldName, "Every detail needs a name."),
  hint: z.string().trim().max(LIMITS.fieldHint, `Keep a hint under ${LIMITS.fieldHint} characters.`),
  changes: z.boolean(),
  suggest: z.boolean().optional(),
});

export const CategoryFormSchema = z.object({
  id: z.uuid(),
  name: text(LIMITS.categoryName, "Give the category a name."),
  active: z.boolean(),
  productTypes,
  fields: z.array(FieldSchema).min(1, "A category needs at least one detail.").max(LIMITS.fields, "That is too many details.")
    .superRefine((fields, ctx) => {
      const seen = new Set<string>();
      for (const f of fields) {
        const name = f.name.toLowerCase();
        if (seen.has(name)) {
          const first = fields.find((x) => x.name.toLowerCase() === name)!.name;
          ctx.addIssue({ code: "custom", message: `Two details are called ${first}. Give each its own name.` });
          return;
        }
        seen.add(name);
      }
    }),
  rules: z.array(text(LIMITS.rule, "A rule can't be empty. Write it or remove it.")).max(LIMITS.rules, "That is too many rules."),
});
export type CategoryForm = z.infer<typeof CategoryFormSchema>;

const cell = z.string().trim().max(LIMITS.cell, `Keep it under ${LIMITS.cell} characters.`);
const BeatSchema = z.object({
  label: z.enum(BEAT_LABELS, { error: "Pick the beat's label from the list." }),
  at: z.number().min(0, LENGTH).max(LIMITS.maxSeconds, LENGTH).nullable(),
  job: z.string().trim().max(LIMITS.job, `Keep it under ${LIMITS.job} characters.`),
  happens: z.string().trim().max(LIMITS.happens, `Keep it under ${LIMITS.happens} characters.`).default(""),
  begins: cell, camera: cell, light: cell,
  framing: cell, movement: cell, product: cell, sample: cell,
});

export const ConceptSourceSchema = z.object({
  url: z.string().trim().max(2000),
  by: z.string().trim().max(LIMITS.sourceBy),
  title: z.string().trim().max(LIMITS.sourceTitle),
  description: z.string().trim().max(LIMITS.sourceDescription),
});

export const ConceptFormSchema = z.object({
  id: z.uuid().nullable(),
  categoryId: z.uuid(),
  name: text(LIMITS.conceptName, "Give the concept a name."),
  idea: text(LIMITS.idea, "Write the concept's one-line idea."),
  cameraStory: z.string().trim().max(LIMITS.cameraStory, `Keep it under ${LIMITS.cameraStory} characters.`),
  feel: z.string().trim().max(LIMITS.feel, `Keep it under ${LIMITS.feel} characters.`),
  clipUrl: z.string().nullable(),
  source: ConceptSourceSchema.nullable(),
  productTypes,
  onScreen: z.enum(ON_SCREEN),
  sound: z.enum(SOUND),
  lengthSeconds: z.number().int(LENGTH).min(LIMITS.minSeconds, LENGTH).max(LIMITS.maxSeconds, LENGTH),
  beats: z.array(BeatSchema).min(1, "Add at least one shot.").max(LIMITS.beats, `A concept has at most ${LIMITS.beats} shots.`)
    .superRefine((beats, ctx) => {
      for (const [i, b] of beats.entries()) {
        if (!b.job) { ctx.addIssue({ code: "custom", message: `Shot ${i + 1} needs its job.` }); return; }
        if (KEPT_CELLS.some((k) => !b[k])) {
          ctx.addIssue({ code: "custom", message: `Shot ${i + 1} needs how it begins, its camera and its light.` });
          return;
        }
      }
    }),
  leftOut: z.array(z.string().trim().min(1).max(LIMITS.leftOutItem, `Keep it under ${LIMITS.leftOutItem} characters.`))
    .max(LIMITS.leftOut, "That is too many items."),
  active: z.boolean(),
}).refine((c) => !!c.clipUrl, { path: ["clipUrl"], message: "Add the concept's video before saving." });
export type ConceptForm = z.infer<typeof ConceptFormSchema>;
