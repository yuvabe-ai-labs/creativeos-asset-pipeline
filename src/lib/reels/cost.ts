import type { AiModelPrice, CreditSettings } from "@/lib/ai-models/types";
import type { ImageModels } from "@/lib/ai-models/model-lists";
import { estimatePanelCredits, panelReferenceCap } from "@/lib/scripts/visualise/panel-inputs";
import { REEL_SKETCH_ASPECT } from "./constants";

// What rough boards cost, in credits (D691, D693). Pure: the browser shows it before a press and
// the server checks the same sum before anything is drawn. The sketch model is fixed (the
// storyboard's), so a sketch is priced exactly as a storyboard panel is.

/** How many of a product's pictures a sketch is sent: as many as the model has room for. */
export function sketchReferenceCount(pictureCount: number, cap: number): number {
  return Math.min(pictureCount, cap);
}

/** One sketch, or null while its price is not known. */
export function sketchCredits(images: ImageModels, price: AiModelPrice | null, settings: CreditSettings | null, pictureCount: number): number | null {
  return estimatePanelCredits(images, price, sketchReferenceCount(pictureCount, panelReferenceCap(images)), REEL_SKETCH_ASPECT, settings);
}

/** Every shot of every board. Null while a sketch's price is not known. */
export function boardsCredits(perSketch: number | null, shotCounts: number[]): number | null {
  return perSketch === null ? null : perSketch * shotCounts.reduce((a, b) => a + b, 0);
}

/** How many whole boards, in order, the credits left cover. `left` null means no limit applies. */
export function boardsCovered(left: number | null, perSketch: number, shotCounts: number[]): number {
  if (left === null) return shotCounts.length;
  let spent = 0;
  let covered = 0;
  for (const shots of shotCounts) {
    spent += shots * perSketch;
    if (spent > left) break;
    covered += 1;
  }
  return covered;
}

export const NOT_ENOUGH = (covered: number, wanted: number) =>
  covered === 0 ? "You don't have the credits for a board." : `Your credits cover ${covered} of ${wanted} boards. Untick ${wanted - covered} to go on.`;
