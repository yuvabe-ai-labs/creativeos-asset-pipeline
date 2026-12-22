import * as z from "zod";
import { apiError, apiOk, withClient, withTryCatch } from "@/lib/api/route-helpers";
import { reelClipMaking, removeReel } from "@/lib/db/reels";
import { CLIP_BUSY } from "@/lib/reels/constants";

type Ctx = { params: Promise<{ id: string; reelId: string }> };

// DELETE /api/clients/:id/reels/:reelId → { ok: true }
// Removes a reel from the page and the list (it is hidden, not erased). Refused while the reel is
// being written or drawn, so a sketch in flight always has a reel to land on (D692), and while its
// clip is being made (D699).

const STILL_DRAWN = "This reel is still being drawn.";

export async function DELETE(req: Request, { params }: Ctx) {
  return withClient(req, params, { need: "delete" }, (clientId, _client, caller) =>
    withTryCatch("Could not remove the reel.", async () => {
      const { reelId } = await params;
      if (!z.uuid().safeParse(reelId).success) return apiError("Not found", 404);
      // A clip being made needs its reel to land on (D699); writing and drawing are decided by the removal.
      const making = await reelClipMaking(clientId, reelId);
      if (making === null) return apiError("Not found", 404);
      if (making) return apiError(CLIP_BUSY, 409);
      const outcome = await removeReel(clientId, reelId, caller.userId);
      if (outcome === "busy") return apiError(STILL_DRAWN, 409);
      return outcome === "removed" ? apiOk({ ok: true }) : apiError("Not found", 404);
    }),
  );
}
