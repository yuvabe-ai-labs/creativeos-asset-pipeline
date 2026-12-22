import "server-only";
import { getJob } from "@/lib/jobs/db";
import { PRODUCT_PAGE_JOB_KIND } from "../constants";

// What a finished page read holds, for the two readers that are not the page itself: the reading
// (the page's words) and the Add product screen (its pictures, never its words).

/** The words of a page this client read, or null when the job is missing, is another kind, is
 *  another client's, or has not succeeded. The words never go to the browser. */
export async function getProductPageWords(jobId: string, clientId: string): Promise<string | null> {
  const job = await getJob<{ clientId: string; url: string }, { text?: string }>(jobId);
  if (!job || job.kind !== PRODUCT_PAGE_JOB_KIND || job.client_id !== clientId || job.status !== "succeeded") return null;
  return typeof job.result?.text === "string" ? job.result.text : null;
}
