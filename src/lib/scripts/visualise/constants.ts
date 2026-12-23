import type { ImageModels } from "@/lib/ai-models/model-lists";

// D346, amended by D424 (28 Oct 2026, user): panels are drawn with Nano Banana 2.1 by default, and
// the model can be changed under Advanced. Only OpenAI and Gemini models are offered: their
// providers fetch every reference themselves, so the inline house style image reaches them
// (Seedream hands URLs to the vendor). D631 (11 Dec 2026, user): Nano Banana 3 by default.
export const PANEL_MODEL_ID = "gemini:gemini-nano-banana-3";
/** The panel models on offer (D424): OpenAI and Gemini, live, plus a hidden one a panel already uses. */
export function panelModelIds(images: ImageModels, ownModelId?: string | null): string[] {
  return images.all
    .filter((m) => (m.provider === "openai" || m.provider === "gemini") && images.isOffered(m.id, ownModelId))
    .map((m) => m.id);
}
export function isPanelModel(images: ImageModels, modelId: string, ownModelId?: string | null): boolean {
  return panelModelIds(images, ownModelId).includes(modelId);
}

/** D339, amended in testing (8 Oct 2026, user) and by D691 (23 Dec 2026, user): an avatar made in a
 *  cast card uses Nano Banana 3 for its face and its views by default, like the panels (D631);
 *  Advanced changes it. (The Studio keeps its own defaults.) */
export const VISUALISE_AVATAR_MODEL_ID = "gemini:gemini-nano-banana-3";

// The cast slot's "Avatar instructions": the box's limit and the brief route's, the same number.
export const CAST_INSTRUCTIONS_MAX = 1000;

/** The script's aspect when the model takes it; every Jackfruit365 reel is 9:16. */
export const PANEL_ASPECTS = ["9:16", "16:9", "1:1", "4:3", "3:4"] as const;
export const PANEL_DEFAULT_ASPECT = "9:16";

/** D345 — the longest prompt the prompt box accepts. */
export const PANEL_PROMPT_MAX = 8000;

/** Longer than a draw can run (the route's maxDuration is 300 s). A take still "running" past
 *  this lost its request (a closed tab, a killed function) and is shown as failed. */
export const PANEL_RUNNING_TIMEOUT_MS = 10 * 60 * 1000;
export const PANEL_TIMED_OUT = "The panel did not finish. Generate it again.";

/** D346 — Generate all draws this many panels at once from the browser. */
export const GENERATE_ALL_CONCURRENCY = 3;

/** D449 — starting points for a panel's Redraw note: framing and staging, never a mood. */
export const PANEL_REDRAW_SUGGESTIONS = ["Closer on the product", "Wider shot", "Face the camera", "Simpler background"];
