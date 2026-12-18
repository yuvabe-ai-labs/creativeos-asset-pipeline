import "server-only";
import { randomUUID } from "node:crypto";
import { failJob, getJob, setJobPhase, startJob, succeedJob } from "@/lib/jobs/db";
import { hasAudioStream, measureVideo, saveStream as saveStreamWithFfmpeg, StreamTooBigError } from "@/lib/media/ffmpeg";
import { isTemplateClipUrl, uploadTemplateClip } from "@/lib/storage";
import { PULL_FAILED, PULL_NO_VIDEO, PULL_NOT_A_PIN, PULL_STEPS, PULL_TOO_BIG, TEMPLATE_CLIP_MAX_SIZE } from "../constants";
import type { ConceptSource, VideoMeasure } from "../schema";
import { downloadPinVideo, downloadStoredClip, isPinVideoUrl, openPinPage, PullError, vetPinStream } from "./fetch";
import { parsePinUrl, pinSource, pinVideoLinks } from "./pin";
import type { PulledClip, PullJobInput } from "./types";

// Spec §4 — the pull, run by the template-clip-pull task. A pin link: open the pin's page, take
// its video (the 720p file, or the stream when the file has no sound), store it and measure it. An
// uploaded video: only measure it. The admin confirms the result before the (paid) reading
// starts. A pull calls no paid service and records no cost or usage.

const [OPENING, GETTING, MEASURING] = PULL_STEPS.map((s) => s.now);

type Deps = {
  fetchImpl?: typeof fetch;
  measure?: typeof measureVideo;
  hasAudio?: typeof hasAudioStream;
  saveStream?: typeof saveStreamWithFfmpeg;
  store?: typeof uploadTemplateClip;
};

/** Gets the job's video and stores the result on the job. Returns it, or null when the job is
 *  missing or the pull failed (the job then carries one of the pull's sentences). Never throws for
 *  a bad link or video. */
export async function runClipPull(jobId: string, deps: Deps = {}): Promise<PulledClip | null> {
  const { fetchImpl = fetch, measure = measureVideo, hasAudio = hasAudioStream, saveStream = saveStreamWithFfmpeg, store = uploadTemplateClip } = deps;
  const job = await getJob<PullJobInput>(jobId);
  if (!job) return null;
  try {
    const input = job.input;
    let clipUrl: string;
    let source: ConceptSource | null = null;
    let bytes: Buffer;
    if ("pinUrl" in input) {
      await startJob(jobId, OPENING);
      const pin = parsePinUrl(input.pinUrl);
      if (!pin) throw new PullError(PULL_NOT_A_PIN);
      const page = await openPinPage(pin, fetchImpl);
      const links = pinVideoLinks(page.html);
      if (!links.mp4 && !links.stream) throw new PullError(PULL_NO_VIDEO);
      source = pinSource(page.html, withoutQuery(page.url));

      await setJobPhase(jobId, GETTING);
      bytes = await takePinVideo(links, { fetchImpl, hasAudio, saveStream });
      clipUrl = await store({ id: randomUUID(), ext: "mp4", body: bytes, contentType: "video/mp4" });
      await setJobPhase(jobId, MEASURING);
    } else {
      await startJob(jobId, MEASURING);
      if (!isTemplateClipUrl(input.clipUrl)) throw new PullError(PULL_FAILED);
      clipUrl = input.clipUrl;
      bytes = await downloadStoredClip(clipUrl, fetchImpl);
    }

    const pulled: PulledClip = { clipUrl, source, measured: await measureOrNull(bytes, extOf(clipUrl), measure, jobId) };
    await succeedJob(jobId, pulled, "Video ready");
    return pulled;
  } catch (e) {
    console.error("[template-clip-pull] the pull failed", { jobId, error: e });
    await failJob(jobId, e instanceof PullError ? e.sentence : PULL_FAILED);
    return null;
  }
}

/** The pin's video: its file, unless the file has no sound and there is a stream (Pinterest's
 *  files are sometimes silent), or there is no file. A stream is read only once every address its
 *  playlists name is checked. Never over the size limit. */
async function takePinVideo(
  links: { mp4: string | null; stream: string | null },
  { fetchImpl, hasAudio, saveStream }: { fetchImpl: typeof fetch; hasAudio: typeof hasAudioStream; saveStream: typeof saveStreamWithFfmpeg },
): Promise<Buffer> {
  if (links.mp4) {
    const file = await downloadPinVideo(links.mp4, fetchImpl);
    if (!links.stream || (await soundOrUnknown(file, hasAudio))) return file;
  }
  const stream = links.stream!;
  await vetPinStream(stream, fetchImpl);
  if (!isPinVideoUrl(stream)) throw new PullError(PULL_FAILED);
  const saved = await saveStream(stream, TEMPLATE_CLIP_MAX_SIZE).catch((e: unknown) => {
    throw e instanceof StreamTooBigError ? new PullError(PULL_TOO_BIG) : e;
  });
  if (saved.length > TEMPLATE_CLIP_MAX_SIZE) throw new PullError(PULL_TOO_BIG);
  if (saved.length === 0) throw new PullError(PULL_FAILED);
  return saved;
}

/** Whether the file has sound; a file ffmpeg can't probe is kept as it is. */
async function soundOrUnknown(file: Buffer, hasAudio: typeof hasAudioStream): Promise<boolean> {
  try {
    return await hasAudio(file, "mp4");
  } catch {
    return true;
  }
}

/** The video's length and cuts, or null: a video that can't be measured is still pulled. */
async function measureOrNull(bytes: Buffer, ext: string, measure: typeof measureVideo, jobId: string): Promise<VideoMeasure | null> {
  try {
    return await measure(bytes, ext);
  } catch (e) {
    console.error("[template-clip-pull] could not measure the video", { jobId, error: e });
    return null;
  }
}

/** A pin's address as stored: the page that answered, without the invite or tracking query a redirect can add. */
const withoutQuery = (href: string) => {
  const url = new URL(href);
  return url.origin + url.pathname;
};

const extOf = (url: string) => new URL(url).pathname.split(".").pop()?.toLowerCase() ?? "mp4";
