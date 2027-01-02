import { task, logger, wait, AbortTaskRunError } from "@trigger.dev/sdk/v3";
import { postGenerationWebhook, postGenerationWebhookSafely, assertWebhookConfig } from "@/lib/generations/post-webhook";
import { ModelUnavailableError, PaidResultError, isFinalAttempt, type ReferenceRefusedError } from "@/lib/generations/task-failure";

// D366 — no automatic retry. A video provider bills the job when it is submitted, so a retry after a
// failed or timed-out poll would pay for a second clip. The operator regenerates instead.
const MAX_ATTEMPTS = 1;

const MOCK_VIDEO_URL = "https://www.w3schools.com/html/mov_bbb.mp4";
const MOCK_DURATION_SECONDS = 8;

type WithoutFirst = { prompt: string; referenceUrls: string[] };

// For the run's read and save below: both are safe to repeat, and nothing is paid.
const twice = <T>(call: () => Promise<T>): Promise<T> => call().catch(call);

/** D745 — keeps on the run that its clip goes without the storyboard. False when the run is no
 *  longer running, or it could not be kept: the clip is then not sent again. */
async function keepWithoutSheet(generationId: string, fallback: WithoutFirst): Promise<boolean> {
  try {
    const [{ getRunningInputs, setRunningInputs }, { inputsWithoutSheet }] = await Promise.all([
      import("@/lib/db/generations"),
      import("@/lib/reels/clip/sheet-fallback"),
    ]);
    const inputs = await twice(() => getRunningInputs(generationId));
    if (inputs === null) return false;
    const kept = inputsWithoutSheet(inputs, fallback);
    return await twice(() => setRunningInputs(generationId, kept));
  } catch (e) {
    logger.error("The clip's second try could not be kept, so it is not made", { generationId, error: e instanceof Error ? e.message : String(e) });
    return false;
  }
}

export const videoGenerateTask = task({
  id: "video-generate",
  // Must outlast the providers' own poll deadlines: Seedance waits up to 30 minutes
  // (POLL_DEADLINE_MS, matching the 30-minute timeout in BytePlus's own samples), and this
  // limit counts compute time, which that in-process polling uses. At 600 a long Seedance job
  // was killed mid-poll with MAX_DURATION_EXCEEDED, which Trigger never retries and which skips
  // the catch below, so no failure webhook was sent and the paid-for video was never collected.
  // 40 minutes = the 30-minute poll plus room to download, store and report the result.
  maxDuration: 2400,
  retry: { maxAttempts: MAX_ATTEMPTS },
  run: async (payload: {
    generationId: string;
    modelId: string;
    prompt: string;
    startFrameUrl?: string;
    endFrameUrl?: string;
    referenceUrls: string[];
    /** D299 — the presenter's voice, on Seedance. Other providers ignore it. */
    referenceAudioUrl?: string;
    /** D688 — each speaker's voice, on Seedance, in the order the prompt numbers them. */
    referenceAudioUrls?: string[];
    /** D483 — edit this stored take instead of generating (Gemini Omni). */
    editVideoUrl?: string;
    params: Record<string, unknown>;
    /** D745 — the same clip without its first picture, a template reel's storyboard sheet. */
    withoutFirst?: WithoutFirst;
    mockMode?: boolean;
  }, { ctx }) => {
    const { generationId, modelId } = payload;
    const MOCK_MODE = payload.mockMode === true;
    // Fail fast on a misconfigured deploy — before the mock wait and before any (paid) provider
    // call, exactly where the pre-D284 inline version checked (restored after the D284 extraction
    // to post-webhook.ts dropped it — review fix).
    const { url: webhookUrl } = assertWebhookConfig();

    if (MOCK_MODE) {
      logger.info("MOCK MODE: simulating video generation", { generationId, modelId });
      await wait.for({ seconds: 30 });
      logger.info("MOCK MODE: returning hardcoded video", { generationId });
      await postGenerationWebhook({
        generationId,
        status: "succeeded",
        videoUrl: MOCK_VIDEO_URL,
        durationSeconds: MOCK_DURATION_SECONDS,
      });
      return;
    }

    try {
      // D564 — the model's row and adapter, from the catalog at run time. A missing one throws
      // here; the catch below reports it as final (one attempt), which refunds.
      const { videoGenerateForTask } = await import("@/lib/video-gen/video-run");
      const generate = await videoGenerateForTask(modelId);

      logger.info("Starting video generation", {
        generationId,
        modelId,
        prompt: payload.prompt.slice(0, 120),
        hasStartFrame: !!payload.startFrameUrl,
        hasEndFrame: !!payload.endFrameUrl,
        referenceCount: payload.referenceUrls?.length ?? 0,
        params: payload.params,
      });

      const input = {
        prompt: payload.prompt,
        startFrameUrl: payload.startFrameUrl,
        endFrameUrl: payload.endFrameUrl,
        referenceUrls: payload.referenceUrls ?? [],
        referenceAudioUrl: payload.referenceAudioUrl,
        referenceAudioUrls: payload.referenceAudioUrls,
        editVideoUrl: payload.editVideoUrl,
        params: payload.params,
      };
      const result = await generate(input).catch(async (e: unknown) => {
        // D745 — Seedance refused the storyboard when the job was submitted, so nothing was made or
        // billed: the clip is sent once more without it. Every other failure stays a failure.
        const fallback = payload.withoutFirst;
        const { sendsWithoutSheet } = await import("@/lib/reels/clip/sheet-fallback");
        if (!fallback || !sendsWithoutSheet(e, fallback)) throw e;
        if (!(await keepWithoutSheet(generationId, fallback))) throw e;
        const refusal = e as ReferenceRefusedError;
        logger.info("The storyboard was refused: the clip is sent once more without it", {
          generationId,
          modelId,
          error: refusal.message,
          positions: refusal.positions,
        });
        return generate({ ...input, prompt: fallback.prompt, referenceUrls: fallback.referenceUrls });
      });

      logger.info("Video generation call succeeded", {
        generationId,
        modelId,
        videoUrl: result.videoUrl,
        durationSeconds: result.durationSeconds,
        // D551 — so a run whose webhook fails can be completed by hand at what the provider billed.
        usage: result.usage ?? null,
      });

      // The video EXISTS and has been billed: nothing from here may lead to a retry.
      let res: Response;
      try {
        res = await postGenerationWebhook({
          generationId,
          status: "succeeded",
          videoUrl: result.videoUrl,
          durationSeconds: result.durationSeconds,
          // D551 — the provider's own usage, so the charge follows what it billed.
          ...(result.usage ? { usage: result.usage } : {}),
        });
      } catch (e) {
        // Name the URL, so a run lost to an unreachable webhook can be reconciled by hand.
        throw new PaidResultError(
          `Video generated but the webhook at ${webhookUrl} was unreachable — ` +
            `videoUrl=${result.videoUrl}: ${e instanceof Error ? e.message : String(e)}`,
        );
      }
      if (!res.ok) {
        throw new PaidResultError(
          `Video generated but the webhook rejected it (${res.status}) — videoUrl=${result.videoUrl}`,
        );
      }
    } catch (e) {
      const error = e instanceof Error ? e.message : "Video generation failed";
      const stack = e instanceof Error ? e.stack : undefined;
      const final = isFinalAttempt(ctx.attempt.number, MAX_ATTEMPTS, e);
      logger.error("Video generation failed", { generationId, modelId, error, stack, attempt: ctx.attempt.number, final });

      // Only a final failure is reported: reporting refunds and closes the generation, so a retry's
      // result would be discarded. Safely: this is the ONLY record of why it failed.
      if (final) {
        await postGenerationWebhookSafely({ generationId, status: "failed", error }, "failure report");
      }
      // A paid result is never retried. Otherwise rethrow, so the run is marked failed with the
      // REAL reason (swallowing it made a failed generation show as a successful run).
      if (e instanceof PaidResultError || e instanceof ModelUnavailableError) throw new AbortTaskRunError(error);
      throw e instanceof Error ? e : new Error(error);
    }
  },
});
