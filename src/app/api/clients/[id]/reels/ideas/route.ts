import * as z from "zod";
import { apiError, apiOk, withClient } from "@/lib/api/route-helpers";
import { IDEAS_FAILED, REEL_LIMITS } from "@/lib/reels/constants";
import { startReelIdeas } from "@/lib/reels/ideas/start";

type Ctx = { params: Promise<{ id: string }> };

// POST /api/clients/:id/reels/ideas { productId, conceptId, stories?, keep? } → 202 { jobId }
// Starts the writing of a concept's ideas for one product. The writing runs in the background;
// the screen follows it at GET …/reels/ideas/:jobId. `keep` names the ticked ideas "More ideas"
// must not write again.

const bodySchema = z.object({
  productId: z.uuid(),
  conceptId: z.uuid(),
  stories: z.array(z.string().trim().min(1).max(REEL_LIMITS.storyChars)).max(REEL_LIMITS.stories).default([]),
  keep: z.array(z.object({ jobId: z.uuid(), ideaId: z.string().min(1).max(80) })).max(REEL_LIMITS.ticked).default([]),
});

export async function POST(req: Request, { params }: Ctx) {
  return withClient(req, params, { need: "generate" }, async (clientId, _client, caller, orgId) => {
    const parsed = bodySchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return apiError("Those stories can't be used. Keep to 5, each up to 300 characters.", 400);
    try {
      const { jobId } = await startReelIdeas({ orgId, clientId, userId: caller.userId, input: parsed.data });
      return apiOk({ jobId }, 202);
    } catch (e) {
      console.error("[api] could not start reel ideas", { clientId, error: e });
      return apiError(IDEAS_FAILED, 502);
    }
  });
}
