import "server-only";
import { getJob } from "@/lib/jobs/db";
import { TEMPLATE_PULL_JOB_KIND } from "../constants";
import type { PulledClip, PullJobInput, PullStatus } from "./types";

/** Where a pull stands, or null when the job is missing or is some other kind of job. */
export async function getClipPullStatus(jobId: string): Promise<PullStatus | null> {
  const job = await getJob<PullJobInput, PulledClip>(jobId);
  if (!job || job.kind !== TEMPLATE_PULL_JOB_KIND) return null;
  return { status: job.status, phase: job.phase_message, error: job.error, pulled: job.status === "succeeded" ? job.result : null };
}
