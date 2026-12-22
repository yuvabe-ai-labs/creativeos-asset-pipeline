import * as z from "zod";
import { apiError, apiOk, withClient, withTryCatch } from "@/lib/api/route-helpers";
import { removeReel } from "@/lib/db/reels";

type Ctx = { params: Promise<{ id: string; reelId: string }> };

// DELETE /api/clients/:id/reels/:reelId → { ok: true }
// Removes a reel from the page and the list (it is hidden, not erased). Refused while the reel is
// being written or drawn, so a sketch in flight always has a reel to land on (D692).

const STILL_DRAWN = "This reel is still being drawn.";

export async function DELETE(req: Request, { params }: Ctx) {
  return withClient(req, params, { need: "delete" }, (clientId, _client, caller) =>
    withTryCatch("Could not remove the reel.", async () => {
      const { reelId } = await params;
      if (!z.uuid().safeParse(reelId).success) return apiError("Not found", 404);
      const outcome = await removeReel(clientId, reelId, caller.userId);
      if (outcome === "busy") return apiError(STILL_DRAWN, 409);
      return outcome === "removed" ? apiOk({ ok: true }) : apiError("Not found", 404);
    }),
  );
}
