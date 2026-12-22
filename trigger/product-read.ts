// trigger/product-read.ts
// Reads one product's pictures and, when it has one, its page into its details (Add product, D669,
// D681: never the brand KB): two Gemini
// calls, then the cleaned reading is stored as the result of the background_jobs row the page
// polls. Nothing is saved as a product here.
//
// Every @/lib import is dynamic — those modules carry `import "server-only"`, a Next.js sentinel
// Trigger.dev's separate build must not evaluate statically (see reconcile-stuck-generations.ts).
//
// One attempt: the reading is paid, and a retry after the model has answered would pay twice.
import { task } from "@trigger.dev/sdk";

export const productReadTask = task({
  id: "product-read",
  maxDuration: 300,
  retry: { maxAttempts: 1 },
  run: async (payload: { jobId: string }) => {
    const { runProductRead } = await import("@/lib/products/read/run");
    // runProductRead settles the job itself, failed or succeeded, and never throws for a bad picture.
    // A job that is no longer queued is skipped, untouched: null here marks nothing.
    const read = await runProductRead(payload.jobId);
    return { read: read !== null };
  },
  // A timeout or out-of-memory never reaches runProductRead's catch: settle the job here.
  onFailure: async ({ payload }) => {
    const [{ getJob, failJob }, { JOB_LIVE_STATUSES }, { READ_FAILED }] = await Promise.all([
      import("@/lib/jobs/db"),
      import("@/lib/jobs/types"),
      import("@/lib/products/constants"),
    ]);
    const job = await getJob(payload.jobId);
    if (job && JOB_LIVE_STATUSES.has(job.status)) await failJob(job.id, READ_FAILED);
  },
});
