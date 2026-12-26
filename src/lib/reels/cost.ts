import type { AiModelPrice, CreditSettings } from "@/lib/ai-models/types";
import type { ImageModels } from "@/lib/ai-models/model-lists";
import { estimatePanelCredits, panelReferenceCap } from "@/lib/scripts/visualise/panel-inputs";
import { REEL_SKETCH_ASPECT } from "./constants";

// What rough boards cost, in credits (D700, D702). Pure: the browser shows it before a press and
// the server checks the same sum before anything is drawn. The sketch model is fixed (the
// storyboard's), so a sketch is priced exactly as a storyboard panel is.

/** The pictures a sketch is drawn from: the product's, and the reel's person when it has one (D715). */
export function sketchPictures(productPictures: number, withPerson: boolean): number {
  return productPictures + (withPerson ? 1 : 0);
}

/** How many of a product's pictures a sketch is sent: as many as the model has room for. */
export function sketchReferenceCount(pictureCount: number, cap: number): number {
  return Math.min(pictureCount, cap);
}

/** One sketch, or null while its price is not known. */
export function sketchCredits(images: ImageModels, price: AiModelPrice | null, settings: CreditSettings | null, pictureCount: number): number | null {
  return estimatePanelCredits(images, price, sketchReferenceCount(pictureCount, panelReferenceCap(images)), REEL_SKETCH_ASPECT, settings);
}

/** Every shot of every board, and `perBoard` once for each (the person's picture, when the reels
 *  have someone on screen). Null while a price is not known. */
export function boardsCredits(perSketch: number | null, shotCounts: number[], perBoard: number | null = 0): number | null {
  return perSketch === null || perBoard === null ? null : perSketch * shotCounts.reduce((a, b) => a + b, 0) + perBoard * shotCounts.length;
}

/** How many whole boards, in order, the credits left cover. `left` null means no limit applies. */
export function boardsCovered(left: number | null, perSketch: number, shotCounts: number[], perBoard = 0): number {
  if (left === null) return shotCounts.length;
  let spent = 0;
  let covered = 0;
  for (const shots of shotCounts) {
    spent += shots * perSketch + perBoard;
    if (spent > left) break;
    covered += 1;
  }
  return covered;
}

export const NOT_ENOUGH = (covered: number, wanted: number) =>
  covered === 0 ? "You don't have the credits for a board." : `Your credits cover ${covered} of ${wanted} boards. Untick ${wanted - covered} to go on.`;
