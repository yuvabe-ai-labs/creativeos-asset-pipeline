import "server-only";
import { getJob } from "@/lib/jobs/db";
import { TEMPLATE_DRAFT_JOB_KIND } from "../constants";
import type { ConceptDraft } from "./clean";
import type { DraftJobInput, DraftStatus } from "./types";

/** Where a reading stands, or null when the job is missing or is some other kind of job. */
export async function getConceptDraftStatus(jobId: string): Promise<DraftStatus | null> {
  const job = await getJob<DraftJobInput, ConceptDraft>(jobId);
  if (!job || job.kind !== TEMPLATE_DRAFT_JOB_KIND) return null;
  return { status: job.status, phase: job.phase_message, error: job.error, draft: job.status === "succeeded" ? job.result : null, clipUrl: job.input?.clipUrl ?? null, source: job.input?.source ?? null };
}
