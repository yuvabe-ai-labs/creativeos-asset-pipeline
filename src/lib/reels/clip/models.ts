import { HAPPY_WAN_MODEL_ID, HAPPY_WAN_PRIME_MODEL_ID, SEEDANCE_MODEL_ID } from "@/lib/ai-models/model-ids";
import { isSeedanceFaceModel } from "@/lib/avatars/generation";
import type { AvatarImageSource } from "@/lib/avatars/schema";
import type { ClipAvatar, ClipShape } from "../schema";

// The models a reel's clip can be made on, and the shapes (D695, D696). Pure: the browser reads it.

export const CLIP_MODEL_IDS = [SEEDANCE_MODEL_ID, HAPPY_WAN_MODEL_ID, HAPPY_WAN_PRIME_MODEL_ID] as const;
export type ClipModelId = (typeof CLIP_MODEL_IDS)[number];
export const CLIP_DEFAULT_MODEL: ClipModelId = SEEDANCE_MODEL_ID;
export const CLIP_SHAPES = [{ id: "9:16", label: "Upright 9:16" }, { id: "16:9", label: "Wide 16:9" }] as const;
export const CLIP_DEFAULT_SHAPE: ClipShape = "9:16";
export const SEEDANCE_NO_PHOTO = "Seedance can't use a real person's photo.";

export function isClipModel(id: string): id is ClipModelId {
  return (CLIP_MODEL_IDS as readonly string[]).includes(id);
}

/** Every model but Seedance takes a photo of a person. */
export function takesPhoto(modelId: ClipModelId): boolean {
  return modelId !== SEEDANCE_MODEL_ID;
}

/** Whether a brand avatar's front was made with Seedream: the only kind of avatar Seedance takes. */
export function madeWithSeedream(source: AvatarImageSource): boolean {
  return source.kind === "generated" && isSeedanceFaceModel(source.modelId);
}

/** Whether this avatar can go to this model: a photo never goes to Seedance; a brand avatar goes to
 *  Seedance only when its front was made with Seedream (madeWithSeedream). */
export function avatarFits(modelId: ClipModelId, avatar: ClipAvatar, madeWithSeedream: boolean): boolean {
  if (takesPhoto(modelId)) return true;
  return avatar.kind === "avatar" && madeWithSeedream;
}

