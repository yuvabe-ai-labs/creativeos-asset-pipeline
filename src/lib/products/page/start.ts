import "server-only";
import { tasks } from "@trigger.dev/sdk";
import { failJob, insertJob, setJobRunId } from "@/lib/jobs/db";
import { PRODUCT_PAGE_JOB_KIND } from "../constants";
import type { PageJobInput } from "./types";

export const PAGE_COULD_NOT_START = "Couldn't start reading the page. Try again.";

/** Queues the reading of one product page. The job belongs to the brand, with no lock key. */
export async function startProductPageRead(args: {
  clientId: string; orgId: string; userId: string; url: string; replaces?: string; productId?: string;
}): Promise<{ jobId: string }> {
  const input: PageJobInput = {
    clientId: args.clientId, url: args.url,
    ...(args.replaces ? { replaces: args.replaces } : {}), ...(args.productId ? { productId: args.productId } : {}),
  };
  const job = await insertJob({ orgId: args.orgId, clientId: args.clientId, kind: PRODUCT_PAGE_JOB_KIND, input, phaseMessage: "Queued…", createdBy: args.userId });
  try {
    const run = await tasks.trigger(PRODUCT_PAGE_JOB_KIND, { jobId: job.id });
    await setJobRunId(job.id, run.id);
  } catch (e) {
    console.error("[product-page-read] could not queue", { jobId: job.id, error: e });
    await failJob(job.id, PAGE_COULD_NOT_START);
    throw new Error(PAGE_COULD_NOT_START);
  }
  return { jobId: job.id };
}
