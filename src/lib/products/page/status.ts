import "server-only";
import { getJob } from "@/lib/jobs/db";
import { PRODUCT_PAGE_JOB_KIND } from "../constants";
import type { PageJobInput, PageRead, PageStatus } from "./types";

// What a page read holds, for the two readers that are not the read itself: the reading (the
// page's words) and the Add product screen (its pictures, never its words).

/** This client's page read, or null when the job is missing, is another kind, or is another client's. */
async function pageJob(jobId: string, clientId: string) {
  const job = await getJob<PageJobInput, Partial<PageRead>>(jobId);
  return job && job.kind === PRODUCT_PAGE_JOB_KIND && job.client_id === clientId ? job : null;
}

/** Where a page read stands, for the screen. The page's words are never part of it. */
export async function getProductPageStatus(jobId: string, clientId: string): Promise<PageStatus | null> {
  const job = await pageJob(jobId, clientId);
  if (!job) return null;
  const done = job.status === "succeeded";
  return {
    status: job.status, phase: job.phase_message, error: job.error, url: job.input?.url ?? "",
    pictures: done ? (Array.isArray(job.result?.pictures) ? job.result.pictures : []) : null,
    hasWords: done && typeof job.result?.text === "string" && job.result.text.length > 0,
  };
}

/** The words of a page this client read, or null unless the read has succeeded. They never go to the browser. */
export async function getProductPageWords(jobId: string, clientId: string): Promise<string | null> {
  const job = await pageJob(jobId, clientId);
  if (!job || job.status !== "succeeded") return null;
  return typeof job.result?.text === "string" ? job.result.text : null;
}
