import "server-only";
import { getClientProduct } from "@/lib/db/products";
import { listConceptsOfCategory } from "@/lib/db/reels";
import { getTemplateCategoryOnly } from "@/lib/db/templates";
import { generateStructured } from "@/lib/image-analysis/gemini";
import { failJob, getJob, setJobPhase, startJob, succeedJob } from "@/lib/jobs/db";
import { buildIdeasUser, rawIdeasSchema, reelIdeasPrompt, REEL_IDEAS_SYSTEM } from "@/prompts/reel-ideas";
import { IDEAS_FAILED, IDEAS_NO_ROOM, IDEAS_STEPS, REEL_LIMITS } from "../constants";
import { conceptsForProduct, ideaRoom } from "../rules";
import { cleanIdeas } from "./clean";
import { ideasFromPicks } from "./status";
import type { IdeasInput, IdeasJobInput, IdeasJobResult } from "./types";

// Writing ideas, run by the template-reel-ideas task: one model call. It reads the concept, the
// product's details, what a reel may say about it and the category's rules (D692): the brand KB is
// never read. The ideas are stored on the job; no reel exists until Next is pressed. The call's
// cost is recorded against the brand; nothing is charged.

const [READING, WRITING] = IDEAS_STEPS.map((s) => s.now);

type Deps = { generate?: typeof generateStructured };

export async function runReelIdeas(jobId: string, deps: Deps = {}): Promise<void> {
  const { generate = generateStructured } = deps;
  const job = await getJob<IdeasJobInput>(jobId);
  // Only a queued job is run: retries are off, so nothing legitimate comes back here.
  if (!job || job.status !== "queued" || !job.client_id) return;
  const clientId = job.client_id;
  try {
    await startJob(jobId, READING);
    const { productId, conceptId, keep } = job.input;
    const product = await getClientProduct(clientId, productId);
    if (!product) return void (await failJob(jobId, IDEAS_FAILED));
    const [category, concepts] = await Promise.all([getTemplateCategoryOnly(product.categoryId), listConceptsOfCategory(product.categoryId)]);
    // The concept must be one this product is offered: switched on, of its category, suiting its type.
    const concept = conceptsForProduct(concepts, product.productType).find((c) => c.id === conceptId);
    if (!category?.active || !concept) return void (await failJob(jobId, IDEAS_FAILED));

    const room = ideaRoom(product.details, category.fields);
    if (room.short) return void (await failJob(jobId, IDEAS_NO_ROOM(room.short.name)));
    const kept = keep.length ? (await ideasFromPicks(clientId, productId, conceptId, keep)) ?? [] : [];
    const count = Math.min(REEL_LIMITS.ideas, room.count) - kept.length;
    const result: IdeasJobResult = { productId, conceptId, ideas: [] };
    if (count <= 0) return void (await succeedJob(jobId, result, IDEAS_STEPS[1].done));

    await setJobPhase(jobId, WRITING);
    const input: IdeasInput = { category, concept, product, stories: job.input.stories.slice(0, count), avoid: kept.map((i) => i.angle), count };
    const raw = await generate({
      model: reelIdeasPrompt.model, system: REEL_IDEAS_SYSTEM, schema: rawIdeasSchema, parts: [{ text: buildIdeasUser(input) }],
      recordFor: { orgId: job.org_id, clientId, userId: job.created_by },
    });
    result.ideas = cleanIdeas(raw, input, () => crypto.randomUUID());
    if (result.ideas.length === 0) return void (await failJob(jobId, IDEAS_FAILED));
    await succeedJob(jobId, result, IDEAS_STEPS[1].done);
  } catch (e) {
    console.error("[template-reel-ideas] writing ideas failed", { jobId, error: e });
    await failJob(jobId, IDEAS_FAILED);
  }
}
