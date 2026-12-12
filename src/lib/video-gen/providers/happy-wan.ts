import "server-only";
import { z } from "zod";
import type { VideoGenInput, VideoGenResult } from "../types";
import { isVideoAudioEnabled } from "../cost";
import { runFalJob } from "./fal-queue";
import { toPlainImageTags } from "./plain-image-tags";

/**
 * D635 — Alibaba's HappyWan and HappyWan Prime on fal, reference-to-video. The endpoint is the
 * catalog row's provider_model_id (alibaba/happy-wan/reference-to-video or
 * alibaba/happy-wan/prime/reference-to-video); both take the same request (fal schema, read
 * 2026-12-12):
 *   - prompt (required); reference_image_urls, up to 50, "Image 1 is the first URL";
 *   - duration an integer 2–45; resolution 480p / 720p / 1080p; aspect_ratio adaptive or a ratio;
 *   - audio, a boolean, default on.
 * There is no start or end frame field and no negative-prompt field. fal bills the generated
 * duration, which the result reports, so the clip's length is read from there.
 */
export type HappyWanRequest = { endpoint: string; body: Record<string, unknown>; durationSeconds: number };

const RESOLUTIONS = ["480p", "720p", "1080p"];
const ASPECT_RATIOS = ["adaptive", "21:9", "16:9", "4:3", "1:1", "3:4", "9:16"];
export const HAPPY_WAN_MIN_SECONDS = 2;
export const HAPPY_WAN_MAX_SECONDS = 45;
export const HAPPY_WAN_MAX_REFERENCES = 50;

function duration(value: unknown): number {
  const n = Number(value ?? 5);
  if (!Number.isFinite(n)) return 5;
  return Math.min(HAPPY_WAN_MAX_SECONDS, Math.max(HAPPY_WAN_MIN_SECONDS, Math.round(n)));
}

export function buildHappyWanRequest(endpoint: string, input: VideoGenInput): HappyWanRequest {
  // The catalog row offers no frame inputs; a request that still carries one is refused, never
  // sent with the frame silently dropped.
  if (input.startFrameUrl || input.endFrameUrl) {
    throw new Error("HappyWan takes reference images only, not a start or end frame");
  }
  const { params } = input;
  const seconds = duration(params.duration);
  const resolution = String(params.resolution ?? "720p");
  const ratio = String(params.aspect_ratio ?? "9:16");
  const references = input.referenceUrls.slice(0, HAPPY_WAN_MAX_REFERENCES);
  return {
    endpoint,
    body: {
      prompt: toPlainImageTags(input.prompt),
      ...(references.length > 0 ? { reference_image_urls: references } : {}),
      duration: seconds,
      resolution: RESOLUTIONS.includes(resolution) ? resolution : "720p",
      aspect_ratio: ASPECT_RATIOS.includes(ratio) ? ratio : "9:16",
      audio: isVideoAudioEnabled(params.audio),
    },
    durationSeconds: seconds,
  };
}

const HappyWanResultSchema = z.object({
  video: z.object({ url: z.string() }),
  duration: z.number().nullish(),
});

export async function generateWithHappyWan(endpoint: string, label: string, input: VideoGenInput): Promise<VideoGenResult> {
  const request = buildHappyWanRequest(endpoint, input);
  const result = await runFalJob(request.endpoint, request.body, HappyWanResultSchema, label);
  const reported = result.duration;
  return {
    videoUrl: result.video.url,
    durationSeconds: typeof reported === "number" && Number.isFinite(reported) && reported > 0 ? reported : request.durationSeconds,
  };
}
