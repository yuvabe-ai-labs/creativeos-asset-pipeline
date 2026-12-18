// D652 — a camera move chosen per shot on the Multishot Prompt node.
//
// The moves are the Motion Prompt node's own (VIDEO_CONTROLS, through CAMERA_TILES), so one shot
// and one clip read the same words for the same move. Every model gets the SAME sentence; only its
// place in the beat differs (`withCamera`). The camera is a field on the beat, never text in it: a
// chip in the sentence would be read as an image reference and block generation, and the writer
// could reword it.
import { CAMERA_TILES } from "./camera-preview";
import type { MultishotCapability } from "./multishot-models";

type MultishotShotFormat = MultishotCapability["shotFormat"];

/** The move's prose, or "" for an unknown value or Auto (no choice). */
export function multishotCameraProse(camera: string | undefined | null): string {
  if (!camera) return "";
  return CAMERA_TILES.find((o) => o.value === camera)?.prose ?? "";
}

/** Whether a stored value is one of the moves a shot can carry (Auto and unknown values are not). */
export function isMultishotCamera(camera: unknown): camera is string {
  return typeof camera === "string" && multishotCameraProse(camera) !== "";
}

/** "Camera: <prose>." — the sentence sent to every model, or "" when the shot has no camera. */
export function cameraClause(camera: string | undefined | null): string {
  const prose = multishotCameraProse(camera);
  return prose ? `Camera: ${prose}.` : "";
}

/**
 * The beat as it is sent: its text with the camera sentence in the place the model reads camera.
 * Seedance's guide writes the camera after the action; every other format leads with it.
 */
export function withCamera(
  text: string,
  camera: string | undefined | null,
  shotFormat: MultishotShotFormat,
): string {
  const clause = cameraClause(camera);
  const beat = text.trim();
  if (!clause) return beat;
  if (!beat) return clause;
  return shotFormat === "bare-timecode" ? `${beat} ${clause}` : `${clause} ${beat}`;
}
