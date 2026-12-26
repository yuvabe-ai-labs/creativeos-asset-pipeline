import * as z from "zod";
import { apiError, apiOk, withClient, withTryCatch } from "@/lib/api/route-helpers";
import { NO_PRICE_MESSAGE } from "@/lib/ai-models/run-price";
import { availableCredits } from "@/lib/billing/available";
import { getClientProduct } from "@/lib/db/products";
import { countReelsInBatch, countReelsOfIdeas, listConceptsOfCategory, listReelRows } from "@/lib/db/reels";
import { getTemplateCategoryOnly } from "@/lib/db/templates";
import { personPrice, sketchPrice } from "@/lib/reels/board/price";
import { startReels } from "@/lib/reels/board/start";
import { REEL_LIMITS } from "@/lib/reels/constants";
import { boardsCovered, NOT_ENOUGH, sketchPictures } from "@/lib/reels/cost";
import { ideasFromPicks } from "@/lib/reels/ideas/status";
import { conceptsForProduct } from "@/lib/reels/rules";

type Ctx = { params: Promise<{ id: string }> };

// GET  /api/clients/:id/reels → { reels }   the brand's Reels list
// POST /api/clients/:id/reels { productId, conceptId, picks, batchId? } → 201 { batchId }
// A reel is started from ideas this brand's own writing produced, read back by id: an idea's
// words are never taken from the browser. Everything is checked before anything is created, so a
// refusal (a rule, a full page, not enough credits) leaves nothing behind and charges nothing.

const NOT_FOUND = "Not found";
const IDEAS_GONE = "Those ideas are no longer available. Write ideas again.";
const ALREADY_STARTED = "These ideas already have their boards.";
const PAGE_FULL = `A page holds up to ${REEL_LIMITS.perPage} reels.`;

const pick = z.object({ jobId: z.uuid(), ideaId: z.string().min(1).max(80) });
const bodySchema = z.object({
  productId: z.uuid(),
  conceptId: z.uuid(),
  picks: z.array(pick).min(1).max(REEL_LIMITS.perPage),
  batchId: z.uuid().optional(),
});

export async function GET(req: Request, { params }: Ctx) {
  return withClient(req, params, { need: "view" }, (clientId, _client, caller, orgId) =>
    withTryCatch("Could not load the reels.", async () =>
      apiOk({ reels: await listReelRows({ clientIds: [clientId], orgId, userId: caller.userId }) }),
    ),
  );
}

export async function POST(req: Request, { params }: Ctx) {
  return withClient(req, params, { need: "generate" }, (clientId, _client, caller, orgId) =>
    withTryCatch("Could not start the boards. Try again.", async () => {
      const parsed = bodySchema.safeParse(await req.json().catch(() => null));
      if (!parsed.success) return apiError("Pick up to 3 ideas.", 400);
      const { productId, conceptId, picks, batchId } = parsed.data;
      if (new Set(picks.map((p) => `${p.jobId}:${p.ideaId}`)).size !== picks.length) return apiError("Pick each idea once.", 400);

      const [product, ideas, onPage, left, alreadyMade] = await Promise.all([
        getClientProduct(clientId, productId),
        ideasFromPicks(clientId, productId, conceptId, picks),
        batchId ? countReelsInBatch(clientId, batchId) : 0,
        availableCredits(orgId),
        // A second press of Next, or a second tab: the same ideas never make, and charge for, a second set of reels.
        countReelsOfIdeas(clientId, picks.map((p) => p.ideaId)),
      ]);
      if (!product) return apiError(NOT_FOUND, 404);
      const [category, concepts, perPerson] = await Promise.all([
        getTemplateCategoryOnly(product.categoryId),
        listConceptsOfCategory(product.categoryId),
        personPrice(),
      ]);
      const concept = category?.active ? conceptsForProduct(concepts, product.productType).find((c) => c.id === conceptId) : undefined;
      if (!concept) return apiError(NOT_FOUND, 404);
      // A reel with a person on screen has its person's picture made first, and is drawn from it (D715).
      const withPerson = concept.onScreen === "person";
      const perSketch = await sketchPrice(sketchPictures(product.pictures.length, withPerson));
      if (!ideas) return apiError(IDEAS_GONE, 400);
      if (alreadyMade > 0) return apiError(ALREADY_STARTED, 409);
      const broken = ideas.find((i) => i.breaks);
      if (broken) return apiError(`"${broken.title}" can't be made: ${broken.breaks}`, 400);
      if (batchId && onPage === 0) return apiError(NOT_FOUND, 404);
      if (onPage + ideas.length > REEL_LIMITS.perPage) return apiError(PAGE_FULL, 400);
      if (perSketch === null || (withPerson && perPerson === null)) return apiError(NO_PRICE_MESSAGE, 502);
      const covered = boardsCovered(left, perSketch, ideas.map((i) => i.shots.length), withPerson ? perPerson ?? 0 : 0);
      if (covered < ideas.length) return apiError(NOT_ENOUGH(covered, ideas.length), 402);

      const started = await startReels({ orgId, clientId, userId: caller.userId, batchId: batchId ?? null, product, concept, ideas });
      return apiOk({ batchId: started.batchId }, 201);
    }),
  );
}
