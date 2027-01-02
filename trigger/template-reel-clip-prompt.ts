// trigger/template-reel-clip-prompt.ts
// The step between a Make it press and Seedance (D744): GPT-6.3 Astra rewrites the builder's prompt
// by following Seedance's own prompt skill, code checks the rewrite, the prompt that will be sent
// is kept on the run, and then this task starts video-generate itself.
//
// Every @/lib import is dynamic: those modules carry `import "server-only"`, which Trigger.dev's
// separate build must not evaluate statically (see template-reel-finish.ts).
//
// One attempt: the rewrite is a paid request and is never made twice. A rewrite that fails, is
// refused by the check or takes too long costs the clip nothing: the builder's prompt is sent.
// video-generate is started under one key for the run ("global": the same whichever run of this
// task asks), so Seedance is asked once even when the start is tried a second time.
//
// A run killed at maxDuration gets no onFailure (Trigger.dev calls no hook then), so no step of
// runClipPrompt may hang: each gives up by itself (CLIP_PROMPT_STEP_MS) and the whole stays well
// inside the limit below.
import { idempotencyKeys, logger, task, tasks } from "@trigger.dev/sdk";

type Payload = import("@/lib/reels/clip/prompt-run").ClipPromptPayload;

/** Fails the run and gives its credits back, through the generation webhook, as video-generate does. */
async function failRun(generationId: string, error: string): Promise<void> {
  const { postGenerationWebhookSafely } = await import("@/lib/generations/post-webhook");
  await postGenerationWebhookSafely({ generationId, status: "failed", error }, "clip prompt");
}

export const templateReelClipPromptTask = task({
  id: "template-reel-clip-prompt",
  // The rewrite is waited for at most two minutes (REWRITE_TIMEOUT_MS); every other step at most
  // fifteen seconds, twice. Under four minutes in all.
  maxDuration: 300,
  retry: { maxAttempts: 1 },
  run: async (payload: Payload) => {
    const [{ runClipPrompt }, { rewriteClipPrompt }, { getRunningInputs, setRunningInputs }] = await Promise.all([
      import("@/lib/reels/clip/prompt-run"),
      import("@/lib/reels/clip/rewrite"),
      import("@/lib/db/generations"),
    ]);
    const result = await runClipPrompt(payload, {
      rewrite: rewriteClipPrompt,
      getInputs: getRunningInputs,
      saveInputs: setRunningInputs,
      startVideo: async (video) => {
        const idempotencyKey = await idempotencyKeys.create(`reel-clip-${video.generationId}`, { scope: "global" });
        await tasks.trigger("video-generate", video, { idempotencyKey });
      },
      fail: failRun,
      log: (message, data) => logger.info(message, data),
    });
    logger.info("clip prompt ended", { generationId: payload.generationId, result });
    return { result };
  },
  // A throw that runClipPrompt did not catch, or a crash the platform reports as a failed run (not
  // a maxDuration kill: see above). The run is failed and refunded at once, unless its clip was
  // already started (then Seedance may be working).
  onFailure: async ({ payload }) => {
    const [{ failIfClipNotStarted }, { getRunningInputs }] = await Promise.all([
      import("@/lib/reels/clip/prompt-run"),
      import("@/lib/db/generations"),
    ]);
    await failIfClipNotStarted(payload.generationId, { getInputs: getRunningInputs, fail: failRun });
  },
});
