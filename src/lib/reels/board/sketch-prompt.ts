import { PANEL_NOBODY_CLAUSE } from "@/lib/scripts/visualise/panel-prompt";
import type { Reel, ReelShot, ShotTextKey } from "../schema";
import { LINE_STYLE_BLOCK, lineStyleReferenceClause } from "./line-style";

// The prompt for one rough sketch (D700): the shot as it is written, drawn as fine line
// art (D745). Pure. What is said or heard in the shot never goes in: a sketch shows what is seen.

/** Which reference images are the product's pictures: they come first, the line style image last. */
function productClause(pictureCount: number): string | null {
  if (pictureCount <= 0) return null;
  const which = pictureCount === 1 ? "Reference image 1 shows the product" : `Reference images 1 to ${pictureCount} show the product`;
  return `${which}: draw its pack's shape and proportions in outline. Draw its label as empty shapes only: the label's edge where it sits on the pack, and its main blocks (a band, a panel, the outline of the logo), with no letters, no words, no numbers and no colour; never copy their background or lighting.`;
}

/** Which reference image is the reel's person: after the product's pictures, before the style image. */
function personClause(personRef: number | null): string | null {
  if (personRef === null) return null;
  return `Reference image ${personRef} shows the person on screen: draw this same person in every shot, with their face, hair, skin tone and build, ` +
    "as a line drawing, never as a photo. Draw them in the clothes this picture shows, the same in every shot, unless the shot's words name other clothes. " +
    "Their pose comes from the shot, and so does how much of them is in frame; never copy the picture's background.";
}

/** The shot's framing wins over every picture sent: without this a close-up of hands is drawn
 *  as a waist-up picture of the person, because their picture and the prompt both show a face. */
function framingClause(hasPerson: boolean): string {
  return "The shot's framing and camera decide what is in the frame. A close-up fills the frame with what the framing names (hands, an arm, the product) and crops everything else out" +
    (hasPerson ? ": draw the person's face only when the framing or what happens names it." : ".");
}

/** The words of a shot that are seen, as the prompt names them. What is said or heard never changes a sketch. */
const SEEN: Partial<Record<ShotTextKey, string>> = {
  happens: "What happens", framing: "Framing", movement: "Movement", product: "The product in frame", begins: "How it begins", camera: "Camera", light: "Light",
};

/** A redraw from a note (D750): the sketch being replaced is sent, so what the note did not touch
 *  stays where it was. `changed` are the words the note changed. */
function earlierClause(ref: number, changed: readonly ShotTextKey[]): string {
  const seen = changed.flatMap((k) => (SEEN[k] ? [SEEN[k]] : []));
  const what = seen.length
    ? `Change only what these words of the shot now say differently: ${seen.join(", ")}.`
    : "Nothing that is seen has changed in the shot's words: draw the same composition again.";
  return `Reference image ${ref} is the earlier sketch of this same shot. Keep its composition: the same framing and camera distance, the same pose, and the same things in the same places. ${what} ` +
    "Where the earlier sketch and the shot's words disagree, the words win. Take its composition only, never its drawing style, its colour or its line.";
}

function onScreenClause(reel: Reel, hasPerson: boolean): string {
  if (reel.onScreen === "none") return PANEL_NOBODY_CLAUSE;
  const who = reel.angle.find((a) => a.key === "who")?.value;
  if (reel.onScreen === "hands") return "Only hands are on screen: one person's two hands and the product. Draw no face.";
  // With the person's own picture the "who" answer is left out: it names who the reel is for
  // ("people with dry skin"), and drawn from, it argues with the picture.
  if (hasPerson) return "One person is on screen, the person of the reference image, the same in every shot.";
  return who ? `On screen: ${who}. The same person in every shot.` : "One person is on screen, the same in every shot.";
}

/** `pictureCount` is how many of the product's pictures are sent; `hasPerson` says the reel's person
 *  follows them; `earlier` says the sketch being replaced follows those, with the words a note
 *  changed. The line style image is always last. */
export function buildSketchPrompt(input: { reel: Reel; shot: ReelShot; pictureCount: number; hasPerson?: boolean; earlier?: readonly ShotTextKey[] | null }): string {
  const { reel, shot, pictureCount } = input;
  const hasPerson = input.hasPerson === true && reel.onScreen === "person";
  const personRef = hasPerson ? pictureCount + 1 : null;
  const earlierRef = input.earlier ? pictureCount + (hasPerson ? 1 : 0) + 1 : null;
  const t = shot.text;
  return [
    LINE_STYLE_BLOCK,
    lineStyleReferenceClause(pictureCount + (hasPerson ? 1 : 0) + (earlierRef ? 1 : 0) + 1),
    productClause(pictureCount),
    personClause(personRef),
    earlierRef && input.earlier ? earlierClause(earlierRef, input.earlier) : null,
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
    framingClause(hasPerson),
    onScreenClause(reel, hasPerson),
    "No words, letters, numbers or captions anywhere in the frame. The product's label is drawn as empty shapes, with nothing written in it.",
  ].filter((line): line is string => line !== null).join("\n");
}
