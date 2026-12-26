import "server-only";
import { getAiCatalog } from "@/lib/ai-models/catalog";
import { imageModelsFrom } from "@/lib/ai-models/model-lists";
import { currentPrice } from "@/lib/ai-models/pricing";
import { creditSettingsAt } from "@/lib/credits/units";
import { PANEL_MODEL_ID } from "@/lib/scripts/visualise/constants";
import { estimateAvatarImageCredits } from "@/lib/avatars/generation";
import { AVATAR_FRONT_ASPECT, SEEDANCE_FACE_MODEL_ID } from "@/lib/avatars/constants";
import { sketchCredits } from "../cost";

/** One sketch's credits at today's price, for a product with this many pictures. Null when the
 *  sketch model has no price: a route then refuses rather than draw for free. The same sum the
 *  browser shows (sketchCredits), from the same catalog. */
/** The credits for a reel's person picture at today's price; null when its model has no price. The
 *  same sum the browser shows (useAvatarCredits). */
export async function personPrice(): Promise<number | null> {
  const catalog = await getAiCatalog();
  const now = new Date();
  return estimateAvatarImageCredits(imageModelsFrom(catalog), currentPrice(catalog, SEEDANCE_FACE_MODEL_ID, now),
    { modelId: SEEDANCE_FACE_MODEL_ID, aspect: AVATAR_FRONT_ASPECT, referenceCount: 0 }, creditSettingsAt(catalog, now));
}

/** `pictureCount` counts the reel's person as one of the pictures (sketchPictures). */
export async function sketchPrice(pictureCount: number): Promise<number | null> {
  const catalog = await getAiCatalog();
  const now = new Date();
  return sketchCredits(imageModelsFrom(catalog), currentPrice(catalog, PANEL_MODEL_ID, now), creditSettingsAt(catalog, now), pictureCount);
}
