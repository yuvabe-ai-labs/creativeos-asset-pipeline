import "server-only";
import { getJob } from "@/lib/jobs/db";
import { TEMPLATE_PULL_JOB_KIND } from "../constants";
import { pullFrom, type PulledClip, type PullJobInput, type PullStatus } from "./types";

/** Where a pull stands, or null when the job is missing or is some other kind of job. */
export async function getClipPullStatus(jobId: string): Promise<PullStatus | null> {
  const job = await getJob<PullJobInput, PulledClip>(jobId);
  if (!job || job.kind !== TEMPLATE_PULL_JOB_KIND) return null;
  return { from: pullFrom(job.input), status: job.status, phase: job.phase_message, error: job.error, pulled: job.status === "succeeded" ? job.result : null };
}
