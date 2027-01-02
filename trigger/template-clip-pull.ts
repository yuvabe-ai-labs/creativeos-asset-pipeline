// trigger/template-clip-pull.ts
// Gets one concept video for Admin › Templates (spec §4): from a public Pinterest pin link it
// fetches the pin's video, stores it and measures its cuts; from an Instagram reel link (D741) it
// asks the provider for the post and does the same with its video; for a video already uploaded it
// only measures it. The result goes on the background_jobs row the concept page polls, and the
// admin confirms it before the (paid) reading starts. A pin or an upload calls no paid service; a
// reel is one paid provider run.
//
// Every @/lib import is dynamic — those modules carry `import "server-only"`, a Next.js sentinel
// Trigger.dev's separate build must not evaluate statically (see reconcile-stuck-generations.ts).
//
// One attempt: a failure is a sentence on the page, which offers trying again or uploading. It
// also means a reel's paid run is never made twice for one press.
import { task } from "@trigger.dev/sdk";

export const templateClipPullTask = task({
  id: "template-clip-pull",
  maxDuration: 300,
  retry: { maxAttempts: 1 },
  run: async (payload: { jobId: string }) => {
    const { runClipPull } = await import("@/lib/templates/pull/run");
    // runClipPull settles the job itself, failed or succeeded, and never throws for a bad link or video.
    const pulled = await runClipPull(payload.jobId);
    return { pulled: pulled !== null };
  },
  // A timeout or out-of-memory never reaches runClipPull's catch: settle the job here.
  onFailure: async ({ payload }) => {
    const [{ getJob, failJob }, { JOB_LIVE_STATUSES }, { PULL_FAILED }] = await Promise.all([
      import("@/lib/jobs/db"),
      import("@/lib/jobs/types"),
      import("@/lib/templates/constants"),
    ]);
    const job = await getJob(payload.jobId);
    if (job && JOB_LIVE_STATUSES.has(job.status)) await failJob(job.id, PULL_FAILED);
  },
});
