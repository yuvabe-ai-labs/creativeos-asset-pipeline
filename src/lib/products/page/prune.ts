import "server-only";
import { listPicturesOfPage } from "@/lib/db/products";
import { getJob, setJobResult } from "@/lib/jobs/db";
import { isProductPictureUrl, removeObject } from "@/lib/storage";
import { PRODUCT_PAGE_JOB_KIND } from "../constants";
import type { PageJobInput, PageRead } from "./types";

/**
 * Once a product is stored, the pictures its page offered that no product took are not kept
 * (D686): they leave the page read's list first, so the screen never offers one that is gone, and
 * then storage. A picture any of this brand's products with this page uses stays, and so do the
 * page's words. Throws when the products can't be read (nothing is removed then: a failed read is
 * never "no product uses it"); a file that won't go is left behind, unlisted.
 */
export async function prunePageRead(clientId: string, jobId: string): Promise<void> {
  const job = await getJob<PageJobInput, PageRead>(jobId);
  if (!job || job.kind !== PRODUCT_PAGE_JOB_KIND || job.client_id !== clientId || job.status !== "succeeded" || !Array.isArray(job.result?.pictures)) return;
  const used = new Set(await listPicturesOfPage(clientId, jobId));
  const kept = job.result.pictures.filter((p) => used.has(p.url));
  const gone = job.result.pictures.filter((p) => !used.has(p.url));
  if (gone.length === 0) return;
  await setJobResult(jobId, { ...job.result, pictures: kept });
  await Promise.allSettled(gone.filter((p) => isProductPictureUrl(p.url, clientId)).map((p) => removeObject(p.url)));
}
