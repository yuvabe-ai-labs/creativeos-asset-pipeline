import { z } from "zod";
import { TEMPLATE_DRAFT_MODEL } from "@/lib/templates/constants";
import { variableFields } from "@/lib/templates/fields";
import { BEAT_LABELS, ON_SCREEN, SOUND, type TemplateCategory, type VideoMeasure } from "@/lib/templates/schema";

// D650, D653 — what the model is asked when it watches one video to draft a concept. Pure (no
// "server-only"): the background task sends it and the tests read it. The app measures the
// video's length and cuts first (a model left alone merges shots and drifts on times), and the
// answer is cleaned in src/lib/templates/draft/clean.ts before anyone sees it.

export const CONCEPT_DRAFT_SYSTEM = `You are watching one short product reel to describe its format, so that other reels can be written like it. Describe the format, not this product: another product should be able to follow it.

What to return:
- name: a short name for the format, two to four words.
- idea: one line saying what the reel does.
- lengthSeconds: the reel's length. When the user message gives a measured length, use it.
- beats: the reel's parts, in order. Each has a label, the kind of shot in a few words, and the second it starts.
  - A label comes from this list only: ${BEAT_LABELS.join(", ")}. A label may repeat.
  - The user message gives the exact seconds where the picture cuts. Every cut starts a new shot.
  - Give one beat per shot, unless two neighbouring shots clearly do the same job. Never invent a beat where there is no cut.
  - A beat's startSeconds must be 0 or one of the listed cut times.
- variables: what this reel turns on. Use only the keys listed in the user message, each with the value this video shows, in a few words.
  - A beat's variables are the listed keys that beat shows or says.
- notCovered: if the reel turns on something none of the listed keys covers (a price, an offer, a season), name it here in a few words. Do not invent a key.
- onScreen: "person" when any person is visible in the reel, even from behind, far away or with the face hidden; "hands" when only hands or arms are ever visible; "none" when no part of a person appears.
- sound: "voice" when someone speaks or narrates; "music" otherwise.`;

export const rawConceptDraftSchema = z.object({
  name: z.string(),
  idea: z.string(),
  lengthSeconds: z.number(),
  onScreen: z.enum(ON_SCREEN),
  sound: z.enum(SOUND),
  beats: z.array(z.object({ label: z.enum(BEAT_LABELS), shot: z.string(), startSeconds: z.number(), variables: z.array(z.string()) })),
  variables: z.array(z.object({ key: z.string(), example: z.string() })),
  notCovered: z.array(z.string()),
});
export type RawConceptDraft = z.infer<typeof rawConceptDraftSchema>;

/** The category's variables (never its fixed details) and, when the app could measure the video,
 *  its length and cuts. */
export function buildConceptDraftUser(category: Pick<TemplateCategory, "name" | "productTypes" | "fields">, measured: VideoMeasure | null): string {
  const lines = [
    `Category: ${category.name}`,
    `Product types it covers: ${category.productTypes.join(", ") || "any"}`,
    "",
    "The variables you may use (key — name: what it holds):",
    ...variableFields(category.fields).map((f) => `- ${f.key} — ${f.name}: ${f.hint}`),
  ];
  if (measured) {
    lines.push("", `Measured length: ${Math.round(measured.lengthSeconds)} s.`);
    lines.push(measured.cuts.length
      ? `The picture cuts at these seconds: ${measured.cuts.join(", ")}. So the reel has ${measured.cuts.length + 1} shots.`
      : "The picture never cuts: the reel is one continuous shot.");
  }
  return lines.join("\n");
}

export const conceptDraftPrompt = { id: "template-concept-draft", version: "1.0.0", model: TEMPLATE_DRAFT_MODEL, system: CONCEPT_DRAFT_SYSTEM } as const;
