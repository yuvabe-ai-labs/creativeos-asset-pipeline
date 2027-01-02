import { SHEET_MAX_PANELS, type SheetMiss } from "../constants";
import type { ClipShape, SketchStatus } from "../schema";

// Whether a clip gets a storyboard sheet of its reel's sketches, and how it is laid out (D745).
// Pure: the browser may read it.

export type SheetGrid = { panels: number; across: number; down: number };

/** As near square as the panels allow, wider than tall when they can't be. */
export function sheetGrid(panels: number): SheetGrid {
  const across = Math.ceil(Math.sqrt(panels));
  return { panels, across, down: Math.ceil(panels / across) };
}

/** The clip's own pixels for an upright clip: the sheet is never larger. */
export function sheetPixels(resolution: string | undefined): { width: number; height: number } {
  if (resolution === "480p") return { width: 480, height: 854 };
  if (resolution === "1080p") return { width: 1080, height: 1920 };
  return { width: 720, height: 1280 };
}

const READY: SketchStatus = "ready";

/** The sketches' addresses in shot order and their grid, or the first reason no sheet goes.
 *  `room` is how many more pictures the video model takes. */
export function sheetPlan({ shots, shape, room }: {
  shots: readonly { sketch: { status: string; url: string | null } }[];
  shape: ClipShape; room: number;
}): { ok: true; urls: string[]; grid: SheetGrid } | { ok: false; miss: SheetMiss } {
  if (shape === "16:9") return { ok: false, miss: "wide" };
  if (shots.length > SHEET_MAX_PANELS) return { ok: false, miss: "tooMany" };
  const urls = shots.flatMap(({ sketch }) => (sketch.status === READY && sketch.url ? [sketch.url] : []));
  if (shots.length === 0 || urls.length < shots.length) return { ok: false, miss: "missing" };
  if (room < 1) return { ok: false, miss: "noRoom" };
  return { ok: true, urls, grid: sheetGrid(shots.length) };
}

/** Whether the reel's newest clip failed with the storyboard sheet among its pictures (D749): the
 *  next clip then goes without it. `clips` are the reel's, the one being made or failed last. */
export function lastFailedWithSheet(clips: ReadonlyArray<{ status: string; sent: { sheetAt: number | null } | null }>): boolean {
  const last = clips.at(-1);
  return last?.status === "failed" && last.sent != null && last.sent.sheetAt !== null;
}
