// trigger/product-page-read.ts
// Reads one product's page into its words and its pictures (Add product, D685): the crawler opens
// the page, its pictures are copied into storage, and the result is stored on the background_jobs
// row the screen polls. Nothing is saved as a product here.
//
// Every @/lib import is dynamic — those modules carry `import "server-only"`, a Next.js sentinel
// Trigger.dev's separate build must not evaluate statically (see reconcile-stuck-generations.ts).
//
// One attempt: the crawl is paid, and a retry after it has answered would pay twice.
import { task } from "@trigger.dev/sdk";

export const productPageReadTask = task({
  id: "product-page-read",
  maxDuration: 300,
  retry: { maxAttempts: 1 },
  run: async (payload: { jobId: string }) => {
    const { runProductPageRead } = await import("@/lib/products/page/run");
    // runProductPageRead settles the job itself, failed or succeeded, and never throws for a bad
    // picture. A job that is no longer queued is skipped, untouched: null here marks nothing.
    const read = await runProductPageRead(payload.jobId);
    return { read: read !== null };
  },
  // A timeout or out-of-memory never reaches runProductPageRead's catch: settle the job here.
  onFailure: async ({ payload }) => {
    const [{ getJob, failJob }, { JOB_LIVE_STATUSES }, { PAGE_FAILED }] = await Promise.all([
      import("@/lib/jobs/db"),
      import("@/lib/jobs/types"),
      import("@/lib/products/constants"),
    ]);
    const job = await getJob(payload.jobId);
    if (job && JOB_LIVE_STATUSES.has(job.status)) await failJob(job.id, PAGE_FAILED);
  },
});
