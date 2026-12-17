import { paramDefaults, type ImageModels } from "@/lib/ai-models/model-lists";
import { imageEstimateUsd } from "@/lib/ai-models/image-price";
import type { AiModelPrice, CreditSettings } from "@/lib/ai-models/types";
import { creditsFromUsd } from "@/lib/credits/units";
import {
  AVATAR_DEFAULT_SHEET_MODEL_ID, AVATAR_FRAMING_CLAUSE, AVATAR_FRONT_ASPECT, AVATAR_SHEET_ASPECT, AVATAR_STYLES, AVATAR_WORKS_WITH, SEEDANCE_FACE_MODEL_ID,
  type AvatarAttributes, type AvatarStyleId,
} from "./constants";
import type { Avatar, AvatarCandidate, AvatarImage } from "./schema";

// Pure, and deliberately without a "server-only" guard: the Studio calls these to show a cost
// before generating, and the routes call the same functions to reserve — so the number on the
// button is the number reserved.

/** The full prompt sent for a front image: who the person is, what the operator wrote, then
 *  what they must not be able to write away. Identity leads (D395): said after a description,
 *  a gender lost to the description's own pronouns. */
export function buildAvatarFrontPrompt(input: {
  description: string;
  attributes: AvatarAttributes;
  styleId: AvatarStyleId;
  /** D471 — what each reference image's person is to this one ("mother"), in reference order. */
  relatives?: string[];
}): string {
  const { gender, age, ethnicity } = input.attributes;
  const who = [ethnicity, gender, age ? `aged ${age}` : undefined].filter(Boolean).join(", ");
  const style = AVATAR_STYLES.find((s) => s.id === input.styleId) ?? AVATAR_STYLES[0];
  return [who ? `Subject: ${who}.` : "", input.description.trim(), familyClause(input.relatives ?? []), style.phrase, AVATAR_FRAMING_CLAUSE]
    .filter(Boolean)
    .join(" ");
}

/** D651 — the current front, changed only as the operator says (an outfit, a colour), with the
 *  front as the one reference image. The person, the style and the framing stay, so the result is
 *  still a usable front. It does not repeat the old description: the reference image carries it,
 *  and an edit of an edit would otherwise nest prompts. */
export function buildAvatarLookEditPrompt(change: string): string {
  return [
    "Edit the reference image. It shows this exact person: keep the same face, hair, skin tone, " +
      "build, age and expression, and draw it in exactly the same style.",
    `Change only this: ${change.trim()}`,
    "Everything the change does not name stays as it is in the reference image.",
    AVATAR_FRAMING_CLAUSE,
  ].join(" ");
}

/** D471 — a blood relative's face beside the brief: a family likeness, never the same face. */
export function familyClause(relatives: string[]): string {
  if (relatives.length === 0) return "";
  const who = relatives.map((r, i) => `reference image ${i + 1} is this person's ${r}`).join("; ");
  return `Family: ${who}. Give this person a clear family resemblance to ${relatives.length > 1 ? "them" : "that person"}: ` +
    "the same skin tone and the features a family shares (face shape, eyes, nose, hair colour and texture), at this " +
    "person's own age and gender. A different person with their own face, never a copy. Take nothing else from the " +
    "reference: not its clothes, pose, background, framing or style.";
}

/** D395 — the sheet is one 16:9 image with the front as its reference; its four views are cut
 *  from it at no further cost. */
export function estimateSheetCredits(images: ImageModels, price: AiModelPrice | null, modelId: string, settings: CreditSettings | null): number | null {
  return estimateAvatarImageCredits(images, price, { modelId, aspect: AVATAR_SHEET_ASPECT, referenceCount: 1 }, settings);
}

/** The Profile sheet's model (and a changed look's): the model the look was generated with, while
 *  it is live — the server refuses a hidden one for an avatar (D563). An uploaded photo, or a look
 *  whose model has gone, uses the sheet default (D425). There is no picker. */
export function sheetModelFor(images: ImageModels, front: AvatarImage | null | undefined): string {
  const look = front?.source.kind === "generated" ? front.source.modelId : null;
  return look && images.status(look) === "live" ? look : images.liveOr(AVATAR_DEFAULT_SHEET_MODEL_ID);
}

/** D651 — a changed look: one front image with the current front as its reference. */
export function estimateLookEditCredits(images: ImageModels, price: AiModelPrice | null, modelId: string, settings: CreditSettings | null): number | null {
  return estimateAvatarImageCredits(images, price, { modelId, aspect: AVATAR_FRONT_ASPECT, referenceCount: 1 }, settings);
}

/** The model's own defaults with the aspect ratio forced. Null for a model the catalog lacks. */
export function avatarImageParams(images: ImageModels, modelId: string, aspect: string): Record<string, unknown> | null {
  const model = images.get(modelId);
  if (!model) return null;
  return { ...paramDefaults(model.params), aspect_ratio: aspect };
}

export function estimateAvatarImageCostUsd(
  images: ImageModels,
  price: AiModelPrice | null,
  input: { modelId: string; aspect: string; referenceCount: number },
): number | null {
  const params = avatarImageParams(images, input.modelId, input.aspect);
  if (!params || !price) return null;
  return imageEstimateUsd(price, {
    modelId: input.modelId,
    quality: params.quality as string | undefined,
    aspectRatio: input.aspect,
    imageSize: params.image_size as string | undefined,
    referenceCount: input.referenceCount,
  });
}

export function estimateAvatarImageCredits(
  images: ImageModels,
  price: AiModelPrice | null,
  input: { modelId: string; aspect: string; referenceCount: number },
  settings: CreditSettings | null,
): number | null {
  const usd = estimateAvatarImageCostUsd(images, price, input);
  return usd === null || !settings ? null : creditsFromUsd(usd, settings);
}

export function isSeedanceFaceModel(modelId: string): boolean {
  return modelId === SEEDANCE_FACE_MODEL_ID;
}

/** The display name of the one model Seedance accepts — from the catalog, so it is named once. */
export function seedanceFaceModelLabel(images: ImageModels): string {
  return images.get(SEEDANCE_FACE_MODEL_ID)?.label ?? "Seedream 5.0 Lite";
}

// ── Batches (the Studio's candidate grid) ─────────────────────────────────────

/** A placeholder for an image still generating. */
export type PendingCandidate = { key: string; batchId: string; modelId: string };

export type CandidateBatch = {
  batchId: string;
  modelId: string;
  /** Null while the batch has produced nothing yet. */
  createdAt: string | null;
  candidates: AvatarCandidate[];
  pendingCount: number;
};

/** De-duplicated by generation, newest first — a list load and a just-finished image can both
 *  deliver the same row. */
export function mergeCandidates(
  current: AvatarCandidate[],
  incoming: AvatarCandidate[],
): AvatarCandidate[] {
  const byId = new Map<string, AvatarCandidate>();
  for (const c of [...current, ...incoming]) byId.set(c.generationId, c);
  return [...byId.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/** One group per Generate click, newest first. A batch still generating sorts first so its
 *  placeholders appear where the operator is looking. */
export function groupCandidatesByBatch(
  candidates: AvatarCandidate[],
  pending: PendingCandidate[],
): CandidateBatch[] {
  const batches = new Map<string, CandidateBatch>();
  const batchFor = (batchId: string, modelId: string) => {
    let batch = batches.get(batchId);
    if (!batch) {
      batch = { batchId, modelId, createdAt: null, candidates: [], pendingCount: 0 };
      batches.set(batchId, batch);
    }
    return batch;
  };
  for (const p of pending) batchFor(p.batchId, p.modelId).pendingCount += 1;
  for (const c of candidates) {
    const batch = batchFor(c.batchId ?? c.generationId, c.modelId);
    batch.candidates.push(c);
    if (!batch.createdAt || c.createdAt > batch.createdAt) batch.createdAt = c.createdAt;
  }
  return [...batches.values()].sort((a, b) => {
    if ((a.pendingCount > 0) !== (b.pendingCount > 0)) return a.pendingCount > 0 ? -1 : 1;
    return (b.createdAt ?? "").localeCompare(a.createdAt ?? "");
  });
}

// ── Which models an avatar works with (D297, spec §8) ─────────────────────────

/** What a face made with this image model will work with — said while the model is chosen,
 *  since that choice is what decides Seedance. */
export function imageModelWorksWith(modelId: string): readonly string[] {
  return isSeedanceFaceModel(modelId) ? AVATAR_WORKS_WITH.seedream : AVATAR_WORKS_WITH.generated;
}

/** The video models this avatar can be used with, by its face. Derived, never stored. */
export function avatarWorksWith(avatar: Pick<Avatar, "front">): readonly string[] {
  if (!avatar.front) return [];
  const source = avatar.front.source;
  return source.kind === "generated" ? imageModelWorksWith(source.modelId) : AVATAR_WORKS_WITH.real;
}

/** "A, B and C" — for the one-line model lists the Studio shows. */
export function listSentence(names: readonly string[]): string {
  if (names.length <= 1) return names.join("");
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}
