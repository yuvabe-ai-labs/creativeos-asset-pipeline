import * as z from "zod";
import { apiError, apiOk, withClient, withTryCatch } from "@/lib/api/route-helpers";
import { AVATAR_DESCRIPTION_MAX } from "@/lib/avatars/constants";
import { ModelRefusedError } from "@/lib/ai-models/runnable";
import { CreditLimitError } from "@/lib/db/credit-transactions";
import { AVATAR_FAILED, createReelAvatar } from "@/lib/reels/clip/avatar";
import { ClipRefused } from "@/lib/reels/clip/refused";

type Ctx = { params: Promise<{ id: string; reelId: string }> };

// POST /api/clients/:id/reels/:reelId/avatar → 201 { avatar }
// Create avatar (D706): one brand avatar from the reel, one paid picture, charged to the reel.
// Body, both optional: `description` (the person, in the person's own words; else the reel's own)
// and `avatarId` (Create again: a new picture on an avatar this reel made).
const Body = z.object({ avatarId: z.uuid().optional(), description: z.string().max(AVATAR_DESCRIPTION_MAX).optional() });
export async function POST(req: Request, { params }: Ctx) {
  return withClient(req, params, { need: "generate" }, (clientId, _client, caller, orgId) =>
    withTryCatch(AVATAR_FAILED, async () => {
      const { reelId } = await params;
      if (!z.uuid().safeParse(reelId).success) return apiError("Not found", 404);
      const body = Body.safeParse(await req.json().catch(() => ({})));
      if (!body.success) return apiError("That description is too long.", 400);
      try {
        const avatar = await createReelAvatar({ orgId, clientId, reelId, userId: caller.userId, userEmail: caller.email, ...body.data });
        return apiOk({ avatar }, 201);
      } catch (e) {
        if (e instanceof ClipRefused) return apiError(e.message, e.status);
        if (e instanceof CreditLimitError) return apiError(e.message, 402);
        if (e instanceof ModelRefusedError) return apiError(e.message, 400);
        throw e;
      }
    }),
  );
}
