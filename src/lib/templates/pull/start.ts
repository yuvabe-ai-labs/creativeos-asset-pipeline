import "server-only";
import { tasks } from "@trigger.dev/sdk";
import { failJob, insertJob, setJobRunId } from "@/lib/jobs/db";
import { TEMPLATE_PULL_JOB_KIND } from "../constants";
import type { PullJobInput } from "./types";

export const COULD_NOT_START_PULL = "Couldn't start getting the video. Try again.";

/** Queues getting one concept video (spec §4). As with the reading, the job belongs to the
 *  admin's own org with no client: it only carries the status, and nothing is billed to anyone. */
export async function startClipPull(args: { input: PullJobInput; orgId: string; userId: string }): Promise<{ jobId: string }> {
  const job = await insertJob({ orgId: args.orgId, clientId: null, kind: TEMPLATE_PULL_JOB_KIND, input: args.input, phaseMessage: "Queued…", createdBy: args.userId });
  try {
    const run = await tasks.trigger(TEMPLATE_PULL_JOB_KIND, { jobId: job.id });
    await setJobRunId(job.id, run.id);
  } catch (e) {
    console.error("[template-clip-pull] could not queue", { jobId: job.id, error: e });
    await failJob(job.id, COULD_NOT_START_PULL);
    throw new Error(COULD_NOT_START_PULL);
  }
  return { jobId: job.id };
}
