// D656 — where a shot's camera chip sits in the editor. Display only: the chip is never part of the
// shot's text, and nothing that builds the prompt reads its position (`withCamera` places the
// camera sentence per model, as in D652). Pure, so the editor's arithmetic is testable in node.

/** The chip's place in `text`: the stored offset kept inside the text, or the start when none. */
export function clampCameraAt(text: string, at: number | null | undefined): number {
  if (typeof at !== "number" || !Number.isFinite(at)) return 0;
  return Math.min(Math.max(0, Math.floor(at)), text.length);
}

/**
 * The chip's place after the text from `from` to `to` was replaced by `inserted` characters (an `@`
 * pick of a reference). A chip after the edit moves with the text after it; one before it stays put.
 */
export function shiftCameraAt(at: number, from: number, to: number, inserted: number): number {
  if (at < to) return Math.min(at, from + inserted);
  return at + inserted - (to - from);
}

/** Whether a search (after `@`, or in the menu's search box) asks for the camera row. */
export function queryWantsCamera(query: string): boolean {
  const q = query.trim().toLowerCase();
  return ["camera", "movement", "move", "angle", "shot"].some((w) => w.startsWith(q) || q.startsWith(w));
}
