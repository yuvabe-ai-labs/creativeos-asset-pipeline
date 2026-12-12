import "server-only";
import { z } from "zod";
import type { VideoGenInput, VideoGenResult } from "../types";
import { normalizeH3Usage } from "../provider-usage";
import { runFalJob } from "./fal-queue";
import { toPlainImageTags } from "./plain-image-tags";
import { fitUrlForLimits, type ImageLimits } from "./provider-images";

/**
 * D635 — MiniMax H3 Max on fal, reference-to-video (endpoint = the row's provider_model_id,
 * minimax/h3-max/reference-to-video). From fal's schema and page, read 2026-12-12:
 *   - prompt and prompt_expansion_mode are required. "disabled" skips MiniMax's rewrite: our
 *     writer has already written the prompt, and the operator sees what is sent;
 *   - image_url opens the clip on that image, end_image_url ends it there;
 *     reference_image_urls takes up to 9 ("Image 1, Image 2");
 *   - duration a number 0.92–15; resolution 480P / 768P / 1080P (upper case); aspect_ratio;
 *   - no audio switch and no negative-prompt field.
 * Billing: the requested duration per second at the resolution's rate, plus reference tokens past
 * the 4,096 every request includes. The result reports `reference_tokens`, which settles the run.
 */
export type H3MaxRequest = { endpoint: string; body: Record<string, unknown>; durationSeconds: number };

const RESOLUTIONS: Record<string, string> = { "480p": "480P", "768p": "768P", "1080p": "1080P" };
const ASPECT_RATIOS = ["adaptive", "21:9", "16:9", "4:3", "1:1", "3:4", "9:16"];
export const H3_MAX_REFERENCES = 9;
export const H3_MIN_SECONDS = 1;
export const H3_MAX_SECONDS = 15;

// "Accepted reference-image aspect ratios range from 2:5 to 5:2." fal states no size or format
// limits, so only the shape is corrected; an image in another format is re-encoded to JPEG.
const H3_IMAGE_LIMITS: ImageLimits = {
  minAspect: 0.4,
  maxAspect: 2.5,
  minPx: 0,
  maxPx: Number.POSITIVE_INFINITY,
  maxBytes: Number.POSITIVE_INFINITY,
  formats: new Set(["jpeg", "png", "webp"]),
};

function duration(value: unknown): number {
  const n = Number(value ?? 5);
  if (!Number.isFinite(n)) return 5;
  return Math.min(H3_MAX_SECONDS, Math.max(H3_MIN_SECONDS, n));
}

export function buildH3MaxRequest(endpoint: string, input: VideoGenInput): H3MaxRequest {
  const { params } = input;
  const seconds = duration(params.duration);
  const ratio = String(params.aspect_ratio ?? "9:16");
  const references = input.referenceUrls.slice(0, H3_MAX_REFERENCES);
  return {
    endpoint,
    body: {
      prompt: toPlainImageTags(input.prompt),
      prompt_expansion_mode: "disabled",
      ...(input.startFrameUrl ? { image_url: input.startFrameUrl } : {}),
      ...(input.endFrameUrl ? { end_image_url: input.endFrameUrl } : {}),
      ...(references.length > 0 ? { reference_image_urls: references } : {}),
      duration: seconds,
      resolution: RESOLUTIONS[String(params.resolution ?? "768p")] ?? "768P",
      aspect_ratio: ASPECT_RATIOS.includes(ratio) ? ratio : "9:16",
    },
    durationSeconds: seconds,
  };
}

const H3ResultSchema = z.object({
  video: z.object({ url: z.string() }),
  reference_tokens: z.number().nullish(),
});

export async function generateWithH3Max(endpoint: string, input: VideoGenInput): Promise<VideoGenResult> {
  const fit = (url: string | undefined, use: "frame" | "reference", label: string) =>
    url ? fitUrlForLimits(url, use, label, H3_IMAGE_LIMITS, "H3 Max") : Promise.resolve(undefined);
  const [startFrameUrl, endFrameUrl, ...referenceUrls] = await Promise.all([
    fit(input.startFrameUrl, "frame", "start frame"),
    fit(input.endFrameUrl, "frame", "end frame"),
    ...input.referenceUrls.slice(0, H3_MAX_REFERENCES).map((u, i) => fit(u, "reference", `reference ${i + 1}`)),
  ]);
  const request = buildH3MaxRequest(endpoint, {
    ...input,
    startFrameUrl,
    endFrameUrl,
    referenceUrls: referenceUrls.filter((u): u is string => Boolean(u)),
  });
  const result = await runFalJob(request.endpoint, request.body, H3ResultSchema, "H3 Max");
  const usage = normalizeH3Usage(request.durationSeconds, result.reference_tokens);
  return { videoUrl: result.video.url, durationSeconds: request.durationSeconds, ...(usage ? { usage } : {}) };
}
