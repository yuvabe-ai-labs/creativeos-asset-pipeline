import "server-only";
import { tasks } from "@trigger.dev/sdk";
import { failJob, insertJob, setJobRunId } from "@/lib/jobs/db";
import { TEMPLATE_DRAFT_JOB_KIND } from "../constants";
import type { ConceptSource } from "../schema";
import type { DraftJobInput } from "./types";

export const COULD_NOT_START = "Couldn't start reading the video. Try again.";

/** Queues the reading of one video (D658). background_jobs needs an org, so the job belongs to
 *  the admin's own, with no client: it only carries the status, and nothing is billed. */
export async function startConceptDraft(args: { categoryId: string; clipUrl: string; source?: ConceptSource | null; orgId: string; userId: string }): Promise<{ jobId: string }> {
  const input: DraftJobInput = { categoryId: args.categoryId, clipUrl: args.clipUrl, source: args.source ?? null };
  const job = await insertJob({ orgId: args.orgId, clientId: null, kind: TEMPLATE_DRAFT_JOB_KIND, input, phaseMessage: "Queued…", createdBy: args.userId });
  try {
    const run = await tasks.trigger(TEMPLATE_DRAFT_JOB_KIND, { jobId: job.id });
    await setJobRunId(job.id, run.id);
  } catch (e) {
    console.error("[template-concept-draft] could not queue", { jobId: job.id, error: e });
    await failJob(job.id, COULD_NOT_START);
    throw new Error(COULD_NOT_START);
  }
  return { jobId: job.id };
}
