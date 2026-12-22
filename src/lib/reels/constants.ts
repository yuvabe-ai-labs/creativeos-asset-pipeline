import { templatePath } from "@/lib/products/constants";
import type { ReelStatus } from "./schema";

// Limits, screen words and paths of a reel from a template (spec 2026-12-22 §4).

export const REEL_LIMITS = { ideas: 5, stories: 5, ticked: 3, perPage: 3, seconds: 20, storyChars: 300 } as const;
/** A rough sketch is always upright; its model is fixed (D691). */
export const REEL_SKETCH_ASPECT = "9:16";
export const SKETCH_RUNNING_TIMEOUT_MS = 600_000;
export const SKETCH_TIMED_OUT = "This sketch took too long. Try again.";
/** The board task's own limit (Cyril, 2026-12-22): a reel written or drawn for longer has stopped. */
export const REEL_STUCK_MS = 15 * 60 * 1000;
export const REEL_STOPPED = "This reel stopped. Try again.";
export const REEL_STATE_LABEL: Record<ReelStatus, string> =
  { writing: "Drawing the board", drawing: "Drawing the board", ready: "Check the board", failed: "Needs a fix" };

export const ideasPath = (slug: string, productId: string) => `${templatePath(slug, productId)}/ideas`;
export const reelsPath = (slug: string, batchId: string, reelId?: string) =>
  `/clients/${slug}/scripts/template/reels/${batchId}${reelId ? `#reel-${reelId}` : ""}`;
