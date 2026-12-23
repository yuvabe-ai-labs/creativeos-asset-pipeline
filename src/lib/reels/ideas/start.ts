import "server-only";
import { tasks } from "@trigger.dev/sdk";
import { failJob, insertJob, setJobRunId } from "@/lib/jobs/db";
import { IDEAS_FAILED, REEL_IDEAS_JOB_KIND } from "../constants";
import type { IdeasJobInput } from "./types";

type Deps = { trigger?: typeof tasks.trigger };

/** Queues the writing of ideas for one product and one concept. The job belongs to the brand, with no lock key. */
export async function startReelIdeas(args: { orgId: string; clientId: string; userId: string; input: IdeasJobInput }, deps: Deps = {}): Promise<{ jobId: string }> {
  const trigger = deps.trigger ?? tasks.trigger;
  const job = await insertJob({ orgId: args.orgId, clientId: args.clientId, kind: REEL_IDEAS_JOB_KIND, input: args.input, phaseMessage: "Queued…", createdBy: args.userId });
  try {
    const run = await trigger(REEL_IDEAS_JOB_KIND, { jobId: job.id });
    await setJobRunId(job.id, run.id);
  } catch (e) {
    console.error("[template-reel-ideas] could not queue", { jobId: job.id, error: e });
    await failJob(job.id, IDEAS_FAILED);
    throw new Error(IDEAS_FAILED);
  }
  return { jobId: job.id };
}
