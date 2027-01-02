import { HAPPY_WAN_MODEL_ID, HAPPY_WAN_PRIME_MODEL_ID, SEEDANCE_MODEL_ID } from "@/lib/ai-models/model-ids";
import { isSeedanceFaceModel } from "@/lib/avatars/generation";
import type { AvatarImageSource } from "@/lib/avatars/schema";
import type { ClipShape } from "../schema";

// The models a reel's clip can be made on, and the shapes (D704, D705). Pure: the browser reads it.

export const CLIP_MODEL_IDS = [SEEDANCE_MODEL_ID, HAPPY_WAN_MODEL_ID, HAPPY_WAN_PRIME_MODEL_ID] as const;
export type ClipModelId = (typeof CLIP_MODEL_IDS)[number];
export const CLIP_DEFAULT_MODEL: ClipModelId = SEEDANCE_MODEL_ID;
export const CLIP_SHAPES = [{ id: "9:16", label: "Upright 9:16" }, { id: "16:9", label: "Wide 16:9" }] as const;
export const CLIP_DEFAULT_SHAPE: ClipShape = "9:16";
/** The resolution a reel's clip is made at unless another is chosen (D737). */
export const CLIP_DEFAULT_RESOLUTION = "1080p";
export const SEEDANCE_NO_PHOTO = "Seedance can't use a real person's photo.";

export function isClipModel(id: string): id is ClipModelId {
  return (CLIP_MODEL_IDS as readonly string[]).includes(id);
}

/** Every model but Seedance takes a photo of a person. */
export function takesPhoto(modelId: ClipModelId): boolean {
  return modelId !== SEEDANCE_MODEL_ID;
}

/** Whether this model's prompt is rewritten in its maker's own form before the clip is made (D744). Seedance only. */
export function rewritesPrompt(modelId: ClipModelId): boolean {
  return modelId === SEEDANCE_MODEL_ID;
}

/** Whether a brand avatar's front was made with Seedream: the only kind of avatar Seedance takes. */
export function madeWithSeedream(source: AvatarImageSource): boolean {
  return source.kind === "generated" && isSeedanceFaceModel(source.modelId);
}

/** Whether an avatar can go to this model. Seedance takes only a picture made with Seedream
 *  (`madeWithSeedream`): the reel's own person, or a brand avatar whose front was made that way.
 *  A photo never is, so it never goes to Seedance. Every other model takes any of them. */
export function avatarFits(modelId: ClipModelId, madeWithSeedream: boolean): boolean {
  return takesPhoto(modelId) || madeWithSeedream;
}


/** The resolution a clip is made at (D737): the one asked for when the model offers it, else 1080p
 *  when the model offers that, else the model's own (`own`). The server and the browser both read
 *  it, so the cost shown is the cost charged. */
export function clipResolution(offered: readonly string[], asked: string | null | undefined, own?: string): string | undefined {
  if (asked && offered.includes(asked)) return asked;
  return offered.includes(CLIP_DEFAULT_RESOLUTION) ? CLIP_DEFAULT_RESOLUTION : own;
}
