import "server-only";
import { listActiveTemplateCategories } from "@/lib/db/templates";
import { generateStructured, type GeminiPart } from "@/lib/image-analysis/gemini";
import { imageAsJpegBase64 } from "@/lib/image-analysis/read-image";
import { failJob, getJob, setJobPhase, startJob, succeedJob } from "@/lib/jobs/db";
import {
  buildCategoryUser, buildDetailsUser, PRODUCT_CATEGORY_SYSTEM, PRODUCT_DETAILS_SYSTEM,
  productReadPrompt, rawCategorySchema, rawDetailsSchema,
} from "@/prompts/product-read";
import { PAGE_TEXT_MAX, READ_FAILED, readSteps } from "../constants";
import { getProductPageWords } from "../page/status";
import type { ProductRead } from "../schema";
import { cleanCategory, cleanKind, cleanProductRead } from "./clean";
import type { ReadJobInput } from "./types";

// The reading itself, run by the product-read task: two model calls, first which category the
// product is, then that category's details and what a reel may say. The sources are the product's
// pictures and, when Get pictures has read one, its page (D681): the brand KB is never read. The
// result is stored on the job; nothing is saved as a product here. Both calls record their cost
// against the brand.

const [LOOKING, READING_PAGE, CATEGORY, DETAILS] = readSteps(true).map((s) => s.now);

type Deps = { fetchImpl?: typeof fetch; generate?: typeof generateStructured; prepare?: typeof imageAsJpegBase64 };

/** Reads the job's pictures and stores the reading on the job. Returns it, or null when the job is
 *  missing, no longer queued, or the reading failed (the job then carries a sentence the page shows). */
export async function runProductRead(jobId: string, deps: Deps = {}): Promise<ProductRead | null> {
  const { fetchImpl = fetch, generate = generateStructured, prepare = imageAsJpegBase64 } = deps;
  const job = await getJob<ReadJobInput>(jobId);
  // Only a queued job is read. One already failed (the start could not record its run) or running
  // must not be paid for again; retries are off, so nothing legitimate comes back here.
  if (!job || job.status !== "queued") return null;
  try {
    await startJob(jobId, LOOKING);
    const { clientId, pictures } = job.input;
    const pageJobId = job.input.pageJobId ?? null;
    const recordFor = { orgId: job.org_id, clientId, userId: job.created_by };

    // Independent of one another: the pictures, the page's words and the categories that are on.
    const [prepared, words, categories] = await Promise.all([
      Promise.all(pictures.map((url) => prepare(url, fetchImpl))),
      pageJobId ? getProductPageWords(pageJobId, clientId) : null,
      listActiveTemplateCategories(),
    ]);
    const images: GeminiPart[] = prepared.map((data) => ({ inlineData: { mimeType: "image/jpeg", data } }));
    // A page whose read can no longer be found is not a failure: the pictures are still read.
    const pageText = words?.trim() ? words.slice(0, PAGE_TEXT_MAX) : null;
    if (pageText) await setJobPhase(jobId, READING_PAGE);

    await setJobPhase(jobId, CATEGORY);
    let chosen: ReturnType<typeof cleanCategory> = null;
    let kind = ""; // what the model took the product to be, said back when no category fits
    if (categories.length > 0) {
      const raw = await generate({
        model: productReadPrompt.model, system: PRODUCT_CATEGORY_SYSTEM, schema: rawCategorySchema, recordFor,
        parts: [...images, { text: buildCategoryUser(categories, pageText) }],
      });
      chosen = cleanCategory(raw, categories);
      kind = cleanKind(raw.kind);
    }
    if (!chosen) {
      const result: ProductRead = { supported: false, categories: categories.map((c) => c.name), ...(kind ? { kind } : {}) };
      await succeedJob(jobId, result, "Done");
      return result;
    }

    await setJobPhase(jobId, DETAILS);
    const rawDetails = await generate({
      model: productReadPrompt.model, system: PRODUCT_DETAILS_SYSTEM, schema: rawDetailsSchema, recordFor,
      parts: [...images, { text: buildDetailsUser(chosen.category, chosen.productType, pageText) }],
    });
    const read = cleanProductRead(chosen.category, { productType: chosen.productType, name: chosen.name }, rawDetails, pageText);
    await succeedJob(jobId, read, "Details ready");
    return read;
  } catch (e) {
    console.error("[product-read] the reading failed", { jobId, error: e });
    await failJob(jobId, READ_FAILED);
    return null;
  }
}
