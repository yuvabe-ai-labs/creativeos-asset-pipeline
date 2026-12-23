import { PANEL_NOBODY_CLAUSE, PANEL_STYLE_BLOCK, styleReferenceClause } from "@/lib/scripts/visualise/panel-prompt";
import type { Reel, ReelShot } from "../schema";

// The prompt for one rough sketch (D700): the shot as it is written, in the storyboard's own house
// style. Pure. What is said or heard in the shot never goes in: a sketch shows what is seen.

/** Which reference images are the product's pictures: they come first, the house style image last. */
function productClause(pictureCount: number): string | null {
  if (pictureCount <= 0) return null;
  const which = pictureCount === 1 ? "Reference image 1 shows the product" : `Reference images 1 to ${pictureCount} show the product`;
  return `${which}: draw its pack, shape, colours and label as they are there; never copy their background or lighting.`;
}

function onScreenClause(reel: Reel): string {
  if (reel.onScreen === "none") return PANEL_NOBODY_CLAUSE;
  const who = reel.angle.find((a) => a.key === "who")?.value;
  if (reel.onScreen === "hands") return "Only hands are on screen: one person's two hands and the product. Draw no face.";
  return who ? `On screen: ${who}. The same person in every shot.` : "One person is on screen, the same in every shot.";
}

export function buildSketchPrompt(input: { reel: Reel; shot: ReelShot; pictureCount: number }): string {
  const { reel, shot, pictureCount } = input;
  const t = shot.text;
  return [
    PANEL_STYLE_BLOCK,
    styleReferenceClause(pictureCount + 1),
    productClause(pictureCount),
    "",
    "THE SHOT (draw one frame of it):",
    `- Place: ${reel.place}`,
    `- What happens: ${t.happens}`,
    `- Framing: ${t.framing}`,
    `- Movement: ${t.movement}`,
    `- The product in frame: ${t.product}`,
    `- How it begins: ${t.begins}`,
    `- Camera: ${t.camera}`,
    `- Light: ${t.light}`,
    "",
    onScreenClause(reel),
    "No words, captions, labels or logos drawn into the frame, except what is printed on the product itself.",
  ].filter((line): line is string => line !== null).join("\n");
}
