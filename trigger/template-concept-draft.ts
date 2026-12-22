// trigger/template-concept-draft.ts
// Reads one video into a concept draft for Admin › Templates (D658, D661): measures its length
// and cuts with ffmpeg, has Gemini describe it, and stores the cleaned draft as the result of the
// background_jobs row the concept page polls. Nothing is saved as a concept here.
//
// Every @/lib import is dynamic — those modules carry `import "server-only"`, a Next.js sentinel
// Trigger.dev's separate build must not evaluate statically (see reconcile-stuck-generations.ts).
//
// One attempt: the reading is paid, and a retry after the model has answered would pay twice.
// A failure is a sentence on the form, which stays open to fill in by hand or try again.
import { task } from "@trigger.dev/sdk";

export const templateConceptDraftTask = task({
  id: "template-concept-draft",
  maxDuration: 600,
  retry: { maxAttempts: 1 },
  run: async (payload: { jobId: string }) => {
    const { runConceptDraft } = await import("@/lib/templates/draft/run");
    // runConceptDraft settles the job itself, failed or succeeded, and never throws for a bad video.
    const draft = await runConceptDraft(payload.jobId);
    return { drafted: draft !== null };
  },
  // A timeout or out-of-memory never reaches runConceptDraft's catch: settle the job here.
  onFailure: async ({ payload }) => {
    const [{ getJob, failJob }, { JOB_LIVE_STATUSES }, { DRAFT_FAILED }] = await Promise.all([
      import("@/lib/jobs/db"),
      import("@/lib/jobs/types"),
      import("@/lib/templates/constants"),
    ]);
    const job = await getJob(payload.jobId);
    if (job && JOB_LIVE_STATUSES.has(job.status)) await failJob(job.id, DRAFT_FAILED);
  },
});
