import "server-only";
import { getJob } from "@/lib/jobs/db";
import { PRODUCT_READ_JOB_KIND } from "../constants";
import type { ProductRead } from "../schema";
import type { ReadJobInput, ReadStatus } from "./types";

/** Where a reading stands, or null when the job is missing, is another kind, or is another brand's. */
export async function getProductReadStatus(jobId: string, clientId: string): Promise<ReadStatus | null> {
  const job = await getJob<ReadJobInput, ProductRead>(jobId);
  if (!job || job.kind !== PRODUCT_READ_JOB_KIND || job.client_id !== clientId) return null;
  return { status: job.status, phase: job.phase_message, error: job.error, read: job.status === "succeeded" ? job.result : null, pictures: job.input?.pictures ?? [], hasPage: Boolean(job.input?.pageJobId) };
}
