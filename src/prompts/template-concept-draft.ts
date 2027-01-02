import { z } from "zod";
import { TEMPLATE_DRAFT_MODEL } from "@/lib/templates/constants";
import { BEAT_LABELS, ON_SCREEN, SOUND, type TemplateCategory, type VideoMeasure } from "@/lib/templates/schema";

// D658, D661, D677 — what the model is asked when it watches one video to draft a concept. Each shot
// also says what happens in it, which every reel then does with its own product (D752). Pure (no
// "server-only"): the background task sends it and the tests read it. The app measures the
// video's length and cuts first (a model left alone merges shots and drifts on times), and the
// answer is cleaned in src/lib/templates/draft/clean.ts before anyone sees it.

export const CONCEPT_DRAFT_SYSTEM = `You are watching one short product reel to write down how it is filmed, so that reels for other products can be filmed the same way. Write the way it is shot, not what it sells. Never name this video's product, brand, price or the words on its pack in any field except sample and leftOut.

What to return:
- name: a short name for this way of filming, two to four words.
- idea: one line saying what the reel does.
- cameraStory: how the camera tells the whole reel, in three to five sentences: where it starts, how it moves from shot to shot, when the product is first shown, how it ends.
- feel: the pace and look, in two or three sentences: how fast it cuts, the light, the colour mood, handheld or steady.
- lengthSeconds: the reel's length. When the user message gives a measured length, use it.
- beats: one per shot, in order.
  - label: from this list only: ${BEAT_LABELS.join(", ")}. A label may repeat.
  - startSeconds: 0 or one of the cut times in the user message. Every cut starts a new shot. Never invent a shot where there is no cut.
  - job: what this shot is for in the reel, in one line a different product could also follow.
  - happens: what happens in this shot, in two or three sentences a different product could also follow: what the person does and how they do it, where they look, the look on their face, and what the shot does for the reel's story (what it sets up, turns or pays off). Say "a product", never this one's name. Write only what is seen in this shot.
  - begins: how the shot starts: on what, and how it arrives from the shot before (a cut, a match cut, a move).
  - camera: the angle, the distance and how the camera moves.
  - light: where the light comes from and how it looks.
  - framing: what is in the frame and where.
  - movement: what moves in the shot, and how.
  - product: where a product sits in the frame and how much of it is seen. Say "a product", never this one's name. Write "not in frame" when there is none.
  - sample: one plain line of what this video actually shows in this shot, product and all.
  Write every one of these for every shot. Never leave one empty.
- leftOut: each thing you kept out because it belongs to this video's own product: its name, its brand, a price, an offer, words on the pack. A few words each.
- places: each different place the reel is filmed in, a word or two each. One entry when the whole reel is in one place.
- onScreen: "person" when any person is visible in the reel, even from behind, far away or with the face hidden; "hands" when only hands or arms are ever visible; "none" when no part of a person appears.
- sound: "voice" when someone speaks or narrates; "music" otherwise.`;

export const rawConceptDraftSchema = z.object({
  name: z.string(),
  idea: z.string(),
  cameraStory: z.string(),
  feel: z.string(),
  lengthSeconds: z.number(),
  onScreen: z.enum(ON_SCREEN),
  sound: z.enum(SOUND),
  beats: z.array(z.object({
    label: z.enum(BEAT_LABELS), startSeconds: z.number(), job: z.string(), happens: z.string(),
    begins: z.string(), camera: z.string(), light: z.string(), framing: z.string(), movement: z.string(), product: z.string(), sample: z.string(),
  })),
  leftOut: z.array(z.string()),
  places: z.array(z.string()),
});
export type RawConceptDraft = z.infer<typeof rawConceptDraftSchema>;

/** The category's name and product types and, when the app could measure the video, its length and cuts. */
export function buildConceptDraftUser(category: Pick<TemplateCategory, "name" | "productTypes">, measured: VideoMeasure | null): string {
  const lines = [`Category: ${category.name}`, `Product types it covers: ${category.productTypes.join(", ") || "any"}`];
  if (measured) {
    lines.push("", `Measured length: ${Math.round(measured.lengthSeconds)} s.`);
    lines.push(measured.cuts.length
      ? `The picture cuts at these seconds: ${measured.cuts.join(", ")}. So the reel has ${measured.cuts.length + 1} shots.`
      : "The picture never cuts: the reel is one continuous shot.");
  }
  return lines.join("\n");
}

export const conceptDraftPrompt = { id: "template-concept-draft", version: "2.1.0", model: TEMPLATE_DRAFT_MODEL, system: CONCEPT_DRAFT_SYSTEM } as const;
