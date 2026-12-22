import * as z from "zod";
import { apiError, apiOk, withClient, withTryCatch } from "@/lib/api/route-helpers";
import { ModelRefusedError } from "@/lib/ai-models/runnable";
import { CreditLimitError } from "@/lib/db/credit-transactions";
import { AVATAR_FAILED, createReelAvatar } from "@/lib/reels/clip/avatar";
import { ClipRefused } from "@/lib/reels/clip/refused";

type Ctx = { params: Promise<{ id: string; reelId: string }> };

// POST /api/clients/:id/reels/:reelId/avatar → 201 { avatar }
// Create avatar (D697): one brand avatar from the reel's Who, one paid picture, charged to the
// avatar and the reel. No body: nothing to choose.
export async function POST(req: Request, { params }: Ctx) {
  return withClient(req, params, { need: "generate" }, (clientId, _client, caller, orgId) =>
    withTryCatch(AVATAR_FAILED, async () => {
      const { reelId } = await params;
      if (!z.uuid().safeParse(reelId).success) return apiError("Not found", 404);
      try {
        const avatar = await createReelAvatar({ orgId, clientId, reelId, userId: caller.userId, userEmail: caller.email });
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
