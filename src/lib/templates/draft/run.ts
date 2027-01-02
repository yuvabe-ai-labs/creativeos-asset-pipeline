import "server-only";
import { getTemplateCategory } from "@/lib/db/templates";
import { generateStructured, type GeminiPart } from "@/lib/image-analysis/gemini";
import { failJob, getJob, setJobPhase, startJob, succeedJob } from "@/lib/jobs/db";
import { measureVideo } from "@/lib/media/ffmpeg";
import { contentTypeForExt } from "@/lib/storage/paths";
import { buildConceptDraftUser, conceptDraftPrompt, rawConceptDraftSchema } from "@/prompts/template-concept-draft";
import { DRAFT_FAILED, DRAFT_STEPS, TEMPLATE_CLIP_MAX_SIZE, TEMPLATE_DRAFT_FPS } from "../constants";
import type { VideoMeasure } from "../schema";
import { cleanConceptDraft, type ConceptDraft } from "./clean";
import type { DraftJobInput } from "./types";

// D658, D661 — the reading itself, run by the template-concept-draft task. The app measures the
// video, the model describes it, and the cleaned draft becomes the job's result. Nothing is saved
// as a concept here: only the admin's Save does that. The cost is not recorded against any agency
// (no `recordFor`): this is platform work with no client, like the market video read.

const [OPENING, MEASURING, WATCHING, WRITING] = DRAFT_STEPS.map((s) => s.now);

type Deps = { fetchImpl?: typeof fetch; generate?: typeof generateStructured; measure?: typeof measureVideo };

/** Reads the job's video and stores a draft on the job. Returns the draft, or null when the job
 *  is missing or the reading failed (the job then carries a sentence the form shows). */
export async function runConceptDraft(jobId: string, deps: Deps = {}): Promise<ConceptDraft | null> {
  const { fetchImpl = fetch, generate = generateStructured, measure = measureVideo } = deps;
  const job = await getJob<DraftJobInput>(jobId);
  if (!job) return null;
  try {
    await startJob(jobId, OPENING);
    const { categoryId, clipUrl } = job.input;
    const found = await getTemplateCategory(categoryId);
    if (!found) throw new Error(`category ${categoryId} no longer exists`);

    const res = await fetchImpl(clipUrl);
    if (!res.ok) throw new Error(`the video answered ${res.status}`);
    const bytes = Buffer.from(await res.arrayBuffer());
    if (bytes.length === 0) throw new Error("the video is empty");
    if (bytes.length > TEMPLATE_CLIP_MAX_SIZE) throw new Error(`the video is ${bytes.length} bytes, over the limit`);
    const ext = new URL(clipUrl).pathname.split(".").pop()?.toLowerCase() ?? "mp4";
    const served = res.headers.get("content-type")?.split(";")[0].trim() ?? "";
    const mimeType = served.startsWith("video/") ? served : contentTypeForExt(ext) || "video/mp4";

    await setJobPhase(jobId, MEASURING);
    let measured: VideoMeasure | null = null;
    try {
      measured = await measure(bytes, ext);
    } catch (e) {
      // The reading still runs: the model gives its own times and the form says they are not measured.
      console.error("[template-concept-draft] could not measure the video", { jobId, error: e });
    }

    await setJobPhase(jobId, WATCHING);
    const parts: GeminiPart[] = [
      { text: buildConceptDraftUser(found.category, measured) },
      { inlineData: { mimeType, data: bytes.toString("base64") }, videoMetadata: { fps: TEMPLATE_DRAFT_FPS } },
    ];
    const raw = await generate({ model: conceptDraftPrompt.model, system: conceptDraftPrompt.system, schema: rawConceptDraftSchema, parts });

    await setJobPhase(jobId, WRITING);
    const draft = cleanConceptDraft(raw, measured);
    await succeedJob(jobId, draft, "Draft ready");
    return draft;
  } catch (e) {
    console.error("[template-concept-draft] the reading failed", { jobId, error: e });
    await failJob(jobId, DRAFT_FAILED);
    return null;
  }
}
