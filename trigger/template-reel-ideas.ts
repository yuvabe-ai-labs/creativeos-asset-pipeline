// trigger/template-reel-ideas.ts
// Writes ideas for one product and one concept (reels from a template, D692): one Gemini call,
// then the checked ideas are stored as the result of the background_jobs row the page polls. No
// reel is started here, and the brand KB is never read.
//
// Every @/lib import is dynamic — those modules carry `import "server-only"`, a Next.js sentinel
// Trigger.dev's separate build must not evaluate statically (see reconcile-stuck-generations.ts).
//
// One attempt: the writing is paid for by the agency, and a retry after the model has answered
// would pay twice.
import { task } from "@trigger.dev/sdk";

export const templateReelIdeasTask = task({
  id: "template-reel-ideas",
  maxDuration: 300,
  retry: { maxAttempts: 1 },
  run: async (payload: { jobId: string }) => {
    const { runReelIdeas } = await import("@/lib/reels/ideas/run");
    // runReelIdeas settles the job itself, failed or succeeded. A job no longer queued is skipped.
    await runReelIdeas(payload.jobId);
  },
  // A timeout or out-of-memory never reaches runReelIdeas's catch: settle the job here.
  onFailure: async ({ payload }) => {
    const [{ getJob, failJob }, { JOB_LIVE_STATUSES }, { IDEAS_FAILED }] = await Promise.all([
      import("@/lib/jobs/db"),
      import("@/lib/jobs/types"),
      import("@/lib/reels/constants"),
    ]);
    const job = await getJob(payload.jobId);
    if (job && JOB_LIVE_STATUSES.has(job.status)) await failJob(job.id, IDEAS_FAILED);
  },
});
