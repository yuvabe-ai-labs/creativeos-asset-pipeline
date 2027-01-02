import "server-only";
import { getAiCatalog } from "@/lib/ai-models/catalog";
import { paramDefaults } from "@/lib/ai-models/model-lists";
import { currentPrice } from "@/lib/ai-models/pricing";
import { NO_PRICE_MESSAGE } from "@/lib/ai-models/run-price";
import { NO_ESTIMATE_MESSAGE } from "@/lib/ai-models/runnable";
import type { AiCatalog, AiModelPrice } from "@/lib/ai-models/types";
import { creditSettingsAt } from "@/lib/credits/units";
import { validateAgainstRules } from "@/lib/video-gen/constraints";
import { asResolutionString, isVideoAudioEnabled } from "@/lib/video-gen/cost";
import type { VideoGenClientModelSpec } from "@/lib/video-gen/types";
import { videoRun } from "@/lib/video-gen/video-run";
import type { ClipShape } from "../schema";
import { clipCredits } from "./cost";
import { clipResolution, type ClipModelId } from "./models";
import { ClipRefused } from "./refused";

export const CLIP_NO_SHAPE = "This model can't make that shape.";
export const CLIP_NO_RESOLUTION = "This model can't make that resolution.";
/** Where a model's row keeps its shape: Seedance's `ratio`, HappyWan's `aspect_ratio`. */
const SHAPE_PARAMS = ["ratio", "aspect_ratio"];

export type ClipPrice = {
  credits: number; price: AiModelPrice; params: Record<string, unknown>; label: string; limits: { min: number; max: number };
  /** The most pictures the model takes in one clip. */
  maxPictures: number;
};

/** The seconds a model makes, from its duration param; its longest clip when the row has no slider. */
function durationLimits(spec: VideoGenClientModelSpec): { min: number; max: number } {
  const c = spec.params.find((p) => p.name === "duration")?.constraints;
  return c?.type === "slider" ? { min: c.min, max: c.max } : { min: 1, max: spec.maxDurationSeconds };
}

/** What a clip is sent with and what it costs (D708): the model's defaults from its catalog row,
 *  with the board's seconds, the shape and the resolution, checked against the row's rules like the canvas's video
 *  route, and priced with clipCredits (the browser's sum). `images` is how many pictures are sent.
 *  A refusal is returned, not thrown. Pass the catalog when the caller already read it. */
export async function clipPrice(
  modelId: ClipModelId, args: { seconds: number; images: number; shape: ClipShape; resolution?: string }, catalog?: AiCatalog,
): Promise<ClipPrice | ClipRefused> {
  const cat = catalog ?? (await getAiCatalog());
  const run = videoRun(cat, modelId);
  if (!run.ok) return new ClipRefused(run.message, 409);
  const spec = run.spec;

  const params: Record<string, unknown> = paramDefaults(spec.params);
  params.duration = args.seconds;
  const shape = spec.params.find((p) => SHAPE_PARAMS.includes(p.name));
  if (!shape || shape.constraints.type !== "select" || !shape.constraints.options.includes(args.shape)) {
    return new ClipRefused(CLIP_NO_SHAPE, 400);
  }
  params[shape.name] = args.shape;
  // The resolution asked for, else 1080p where the model makes it (D737). One it does not offer is
  // refused, never swapped for another (D97).
  const res = spec.params.find((p) => p.name === "resolution")?.constraints;
  const offered = res?.type === "select" ? res.options : [];
  if (args.resolution !== undefined && !offered.includes(args.resolution)) return new ClipRefused(CLIP_NO_RESOLUTION, 400);
  const resolution = clipResolution(offered, args.resolution, asResolutionString(params.resolution));
  if (resolution !== undefined) params.resolution = resolution;

  // D97 — rejected, never corrected. Only references are sent: no frames.
  const violation = validateAgainstRules(spec.rules, { params, hasStartFrame: false, hasEndFrame: false, referenceCount: args.images });
  if (violation) return new ClipRefused(violation, 400);

  const now = new Date();
  const price = currentPrice(cat, modelId, now);
  if (!price) return new ClipRefused(NO_PRICE_MESSAGE, 409);
  const credits = clipCredits(price, creditSettingsAt(cat, now), {
    seconds: args.seconds, resolution: asResolutionString(params.resolution), audioEnabled: isVideoAudioEnabled(params.audio), images: args.images,
  });
  if (credits === null) return new ClipRefused(NO_ESTIMATE_MESSAGE, 409);
  return { credits, price, params, label: spec.label, limits: durationLimits(spec), maxPictures: spec.imageInputs.maxReferenceImages };
}
