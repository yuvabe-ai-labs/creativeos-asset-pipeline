import "server-only";
import { tasks } from "@trigger.dev/sdk";
import { failJob, insertJob, setJobRunId } from "@/lib/jobs/db";
import { PRODUCT_READ_JOB_KIND } from "../constants";
import type { ReadJobInput } from "./types";

export const COULD_NOT_START = "Couldn't start filling in the details. Try again.";

/** Queues the reading of one product's pictures and, when it has one, its page. The job belongs to the brand, with no lock key. */
export async function startProductRead(args: { clientId: string; orgId: string; userId: string; pictures: string[]; pageJobId: string | null }): Promise<{ jobId: string }> {
  const input: ReadJobInput = { clientId: args.clientId, pictures: args.pictures, pageJobId: args.pageJobId };
  const job = await insertJob({ orgId: args.orgId, clientId: args.clientId, kind: PRODUCT_READ_JOB_KIND, input, phaseMessage: "Queued…", createdBy: args.userId });
  try {
    const run = await tasks.trigger(PRODUCT_READ_JOB_KIND, { jobId: job.id });
    await setJobRunId(job.id, run.id);
  } catch (e) {
    console.error("[product-read] could not queue", { jobId: job.id, error: e });
    await failJob(job.id, COULD_NOT_START);
    throw new Error(COULD_NOT_START);
  }
  return { jobId: job.id };
}
