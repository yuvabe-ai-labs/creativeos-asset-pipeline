// Types of place.mjs, for the app's tests and code that import it.
export type FoundBox = { kind: "face" | "label" | "product"; x: number; y: number; w: number; h: number };
export type Look = { cuts: number[]; frames: Array<{ t: number; found: FoundBox[] }> };
export type Rect = { x: number; y: number; w: number; h: number };
/** A box of the page's own (the end card's pill), up from `from` to `to` seconds. */
export type OwnBox = Rect & { from: number; to: number };
export type Placed = { perLine: Array<{ dy: number; off: boolean }>; shots: number; moved: number; off: number };
export const FRAME: { width: number; height: number };
export const HOME: { low: number; middle: number };
export const PLACE: {
  step: number; weight: { face: number; label: number; product: number }; far: number; over: { face: number; label: number };
  margin: number; wide: number; maxBoxes: number; maxFrames: number;
};
export function cleanLook(value: unknown): Look;
export function lineRect(
  line: { from: number; to: number }, words: ReadonlyArray<{ text: string }>,
  rule: { size: number; letter: number; pad: number; where: "low" | "middle"; keySize?: number }, stressed: readonly number[],
): Rect;
export function placeLines(args: { lines: ReadonlyArray<{ start: number; end: number }>; rects: readonly Rect[]; look: Look; clipSeconds: number; own?: readonly OwnBox[] }): Placed;
