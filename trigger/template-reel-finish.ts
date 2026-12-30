// trigger/template-reel-finish.ts
// Finishes one clip of a template reel (D723, D730): listens to it, records the finish page with
// Chrome (HyperFrames) so the captions are laid over it, checks the file and stores it beside the
// clip. The clip itself is never changed, and nothing is charged.
//
// Every @/lib import is dynamic: those modules carry `import "server-only"`, which Trigger.dev's
// separate build must not evaluate statically (see editor-export.ts).
//
// Two attempts (the spec: "the app tries again by itself, once"). The one paid request, listening,
// is never made twice: the heard words are saved on the finish's row before the render starts, and
// a second attempt reads them back. A failure the speech service answered with is final.
//
// Chrome and HyperFrames are in the deployed image only (trigger.config.ts), so on a laptop's
// `trigger dev` this fails at once with FinishNotHere and the reel shows Try again.
import { AbortTaskRunError, logger, task } from "@trigger.dev/sdk";

type Payload = import("@/lib/reels/finish/run").FinishPayload;

export const templateReelFinishTask = task({
  id: "template-reel-finish",
  // The size the proof rendered on (D723). REEL_FINISH_MACHINE overrides it per run, to try a smaller one.
  machine: "medium-2x",
  maxDuration: 900,
  retry: { maxAttempts: 2 },
  run: async (payload: Payload) => {
    const [{ runReelFinish }, { finishDeps }, { FinalFinishFailure, FinishNotHere }] = await Promise.all([
      import("@/lib/reels/finish/run"),
      import("@/lib/reels/finish/deps"),
      import("@/lib/reels/finish/errors"),
    ]);
    try {
      const result = await runReelFinish(payload, finishDeps(payload, (message, data) => logger.info(message, data)));
      logger.info("finish ended", { reelId: payload.reelId, versionId: payload.versionId, result });
      return { result };
    } catch (err) {
      // The raw reason stays here; the person reads one plain line (onFailure).
      logger.error("finish failed", { reelId: payload.reelId, versionId: payload.versionId, error: err instanceof Error ? err.message : String(err) });
      if (err instanceof FinalFinishFailure || err instanceof FinishNotHere) throw new AbortTaskRunError(err.message);
      throw err;
    }
  },
  // After the last attempt, and for a timeout or out-of-memory that never reaches the catch above.
  onFailure: async ({ payload }) => {
    const [{ failFinishIfLive }, { FINISH_FAILED }] = await Promise.all([import("@/lib/db/reel-finishes"), import("@/lib/reels/constants")]);
    // Only the finish this run still holds: one started again since belongs to another run.
    await failFinishIfLive(payload.versionId, payload.token, FINISH_FAILED);
  },
});
