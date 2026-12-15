import type { VideoPromptTarget } from "@/prompts/video-prompt-shared";
import { KLING_4_MODEL_ID } from "@/lib/ai-models/model-ids";

/**
 * D635 — the provider whose prompt style a video model's prompts are written in. Client-safe.
 *
 * HappyWan (alibaba) and H3 Max (minimax) are reference-led models that name images by position,
 * as Seedance does, so their requests carry the lines Seedance's do (roles, prompt, then the
 * no-text and sound lines). D638 — each has its own writer (promptTargetOf). Behaviour that belongs to Seedance itself
 * (the presenter's voice as an audio reference, refusing profile sheets) still checks the real
 * provider, not this.
 */
export function promptProviderOf(provider: string | undefined): string | undefined {
  return provider === "alibaba" || provider === "minimax" ? "seedance" : provider;
}

/**
 * D638 — the writer a video model's single-take prompt is written by. By model where one model of
 * a provider has its own writer (Kling 4.0), else by provider; an unknown model gets Veo's, the
 * provider-neutral one.
 */
export function promptTargetOf(model: { id?: string; provider?: string } | undefined): VideoPromptTarget {
  if (model?.id === KLING_4_MODEL_ID) return "kling-4";
  switch (model?.provider) {
    case "kling": return "kling";
    case "gemini": return "gemini-omni";
    case "seedance": return "seedance";
    case "alibaba": return "happy-wan";
    case "minimax": return "h3";
    default: return "veo";
  }
}
