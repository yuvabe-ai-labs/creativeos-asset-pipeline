import * as z from "zod";

// Reel templates (spec 2026-12-09-template-reels-design.md §4, §5, §9). A category asks the same
// details about every product; a concept is a format of reel that changes some of them.

export const FIELD_KINDS = ["fixed", "variable"] as const;
export type FieldKind = (typeof FIELD_KINDS)[number];
export const ON_SCREEN = ["person", "hands", "none"] as const;
export type OnScreen = (typeof ON_SCREEN)[number];
export const SOUND = ["voice", "music"] as const;
export type Sound = (typeof SOUND)[number];
/** The only labels a beat can have (D653); a label may repeat within a concept. */
export const BEAT_LABELS = ["HOOK", "INTRO", "STORY", "STEP", "BODY", "PAYOFF", "OUTRO"] as const;
export type BeatLabel = (typeof BEAT_LABELS)[number];

/** `key` never changes once saved: products store answers under it and concepts refer to it. */
export type ScaffoldField = { key: string; name: string; hint: string; kind: FieldKind };
/** `at` is seconds into the concept's video, to one decimal; null when it has no video. */
export type ConceptBeat = { label: BeatLabel; shot: string; at: number | null; variables: string[] };
/** What the app measured in a video: cuts in seconds, to one decimal, ascending. */
export type VideoMeasure = { lengthSeconds: number; cuts: number[] };
export type ConceptVariable = { key: string; example: string };

export type TemplateCategory = {
  id: string; key: string; name: string; active: boolean; productTypes: string[]; fields: ScaffoldField[]; sort: number;
};
export type TemplateConcept = {
  id: string; categoryId: string; name: string; idea: string; clipUrl: string | null; productTypes: string[];
  onScreen: OnScreen; sound: Sound; lengthSeconds: number; beats: ConceptBeat[]; variables: ConceptVariable[];
  active: boolean; sort: number;
};

export const LIMITS = {
  categoryName: 60, productType: 40, productTypes: 40, fieldName: 40, fieldHint: 160, fields: 30,
  conceptName: 60, idea: 200, shot: 200, beats: 12, example: 120, variables: 30, minSeconds: 5, maxSeconds: 60,
} as const;

const LENGTH = "A concept runs 5 to 60 seconds.";
const text = (max: number, empty: string) => z.string().trim().min(1, empty).max(max, `Keep it under ${max} characters.`);
const productTypes = z.array(text(LIMITS.productType, "A product type needs a name.")).max(LIMITS.productTypes, "That is too many product types.");

export const NewCategorySchema = z.object({ name: text(LIMITS.categoryName, "Give the category a name.") });

const FieldSchema = z.object({
  key: z.string().optional(),
  name: text(LIMITS.fieldName, "Every field needs a name."),
  hint: z.string().trim().max(LIMITS.fieldHint, `Keep a hint under ${LIMITS.fieldHint} characters.`),
  kind: z.enum(FIELD_KINDS),
});

export const CategoryFormSchema = z.object({
  id: z.uuid(),
  name: text(LIMITS.categoryName, "Give the category a name."),
  active: z.boolean(),
  productTypes,
  fields: z.array(FieldSchema).min(1, "A category needs at least one field.").max(LIMITS.fields, "That is too many fields.")
    .superRefine((fields, ctx) => {
      const seen = new Set<string>();
      for (const f of fields) {
        const name = f.name.toLowerCase();
        if (seen.has(name)) {
          const first = fields.find((x) => x.name.toLowerCase() === name)!.name;
          ctx.addIssue({ code: "custom", message: `Two fields are called ${first}. Give each its own name.` });
          return;
        }
        seen.add(name);
      }
    }),
});
export type CategoryForm = z.infer<typeof CategoryFormSchema>;

const BeatSchema = z.object({
  label: z.enum(BEAT_LABELS, { error: "Pick the beat's label from the list." }),
  shot: text(LIMITS.shot, "Say what kind of shot each beat is."),
  at: z.number().min(0, LENGTH).max(LIMITS.maxSeconds, LENGTH).nullable(),
  variables: z.array(z.string()),
});

export const ConceptFormSchema = z.object({
  id: z.uuid().nullable(),
  categoryId: z.uuid(),
  name: text(LIMITS.conceptName, "Give the concept a name."),
  idea: text(LIMITS.idea, "Write the concept's one-line idea."),
  clipUrl: z.string().nullable(),
  productTypes,
  onScreen: z.enum(ON_SCREEN),
  sound: z.enum(SOUND),
  lengthSeconds: z.number().int(LENGTH).min(LIMITS.minSeconds, LENGTH).max(LIMITS.maxSeconds, LENGTH),
  beats: z.array(BeatSchema).min(1, "Add at least one beat.").max(LIMITS.beats, `A concept has at most ${LIMITS.beats} beats.`),
  variables: z.array(z.object({ key: z.string().min(1), example: z.string().trim().max(LIMITS.example, `Keep an example under ${LIMITS.example} characters.`) }))
    .min(1, "Tick at least one variable, or every idea would be the same.").max(LIMITS.variables)
    .refine((vars) => new Set(vars.map((v) => v.key)).size === vars.length, "A variable is listed twice."),
  active: z.boolean(),
});
export type ConceptForm = z.infer<typeof ConceptFormSchema>;
