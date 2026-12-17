import "server-only";
import { z } from "zod";
import type { VideoGenInput, VideoGenResult } from "../types";
import { isVideoAudioEnabled } from "../cost";
import { runFalJob } from "./fal-queue";
import { toPlainImageTags } from "./plain-image-tags";

/**
 * D635, D651 — Alibaba's HappyWan and HappyWan Prime on fal. One model, three fal endpoints; the
 * catalog row's provider_model_id names the first (alibaba/happy-wan/reference-to-video or
 * alibaba/happy-wan/prime/reference-to-video), and the request's inputs pick:
 *   - reference-to-video: reference images, or words alone;
 *   - image-to-video: a start frame, an end frame or both, with no references;
 *   - edit-video: a finished take and up to 50 reference images.
 * Fields (fal schemas, read 2026-12-12 and 2026-12-17):
 *   - prompt (required); reference_image_urls, up to 50, "Image 1 is the first URL";
 *   - duration an integer 2–45; resolution 480p / 720p / 1080p; aspect_ratio adaptive or a ratio;
 *   - audio, a boolean, default on.
 * With a frame, the shape follows it ("Adaptive follows the input media"). An edit has no duration or
 * aspect_ratio: the output "follows the source length". None has a negative-prompt field. fal bills the generated
 * duration, which the result reports, so the clip's length is read from there.
 */
export type HappyWanRequest = { endpoint: string; body: Record<string, unknown>; durationSeconds: number };

const RESOLUTIONS = ["480p", "720p", "1080p"];
const ASPECT_RATIOS = ["adaptive", "21:9", "16:9", "4:3", "1:1", "3:4", "9:16"];
export const HAPPY_WAN_MIN_SECONDS = 2;
export const HAPPY_WAN_MAX_SECONDS = 45;
export const HAPPY_WAN_MAX_REFERENCES = 50;

/** The endpoint beside the row's own: "…/reference-to-video" → "…/edit-video". */
function siblingEndpoint(endpoint: string, name: "image-to-video" | "edit-video"): string {
  return endpoint.replace(/[^/]+$/, name);
}

function duration(value: unknown): number {
  const n = Number(value ?? 5);
  if (!Number.isFinite(n)) return 5;
  return Math.min(HAPPY_WAN_MAX_SECONDS, Math.max(HAPPY_WAN_MIN_SECONDS, Math.round(n)));
}

export function buildHappyWanRequest(endpoint: string, input: VideoGenInput): HappyWanRequest {
  const { params } = input;
  const resolution = String(params.resolution ?? "720p");
  const references = input.referenceUrls.slice(0, HAPPY_WAN_MAX_REFERENCES);
  const shared = {
    prompt: toPlainImageTags(input.prompt),
    ...(references.length > 0 ? { reference_image_urls: references } : {}),
    resolution: RESOLUTIONS.includes(resolution) ? resolution : "720p",
    audio: isVideoAudioEnabled(params.audio),
  };

  if (input.editVideoUrl) {
    const takeSeconds = Number(params.durationSeconds);
    if (!Number.isFinite(takeSeconds) || takeSeconds <= 0) throw new Error("Edit has no recorded take length");
    return {
      endpoint: siblingEndpoint(endpoint, "edit-video"),
      // An edit has sound unless the take was made without it; only then does the request carry a setting.
      body: { ...shared, video_url: input.editVideoUrl, audio: params.audio === undefined || isVideoAudioEnabled(params.audio) },
      durationSeconds: takeSeconds,
    };
  }

  const seconds = duration(params.duration);
  if (input.startFrameUrl || input.endFrameUrl) {
    // The row's rules keep these apart; a request that still carries both is refused, never sent
    // with the references silently dropped.
    if (references.length > 0) throw new Error("HappyWan can't use reference images together with a start or end frame");
    return {
      endpoint: siblingEndpoint(endpoint, "image-to-video"),
      body: {
        ...shared,
        ...(input.startFrameUrl ? { start_image_url: input.startFrameUrl } : {}),
        ...(input.endFrameUrl ? { end_image_url: input.endFrameUrl } : {}),
        duration: seconds,
        aspect_ratio: "adaptive",
      },
      durationSeconds: seconds,
    };
  }

  const ratio = String(params.aspect_ratio ?? "9:16");
  return {
    endpoint,
    body: { ...shared, duration: seconds, aspect_ratio: ASPECT_RATIOS.includes(ratio) ? ratio : "9:16" },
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
