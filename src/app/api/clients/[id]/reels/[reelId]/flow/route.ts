import * as z from "zod";
import { apiError, apiOk, withClient, withTryCatch } from "@/lib/api/route-helpers";
import { getReelForRun, saveShotsChanges } from "@/lib/db/reels";
import { flowReel } from "@/lib/reels/board/flow";
import { scriptInput } from "@/lib/reels/board/run";
import { BOARD_NOT_READY, FLOW_FAILED, REEL_BUSY } from "@/lib/reels/constants";
import type { ShotTextKey } from "@/lib/reels/schema";
import { canEditShots } from "@/lib/reels/rules";

type Ctx = { params: Promise<{ id: string; reelId: string }> };

// POST /api/clients/:id/reels/:reelId/flow → 200 { ok: true, changed: { [shotId]: key[] } }
// Rewrites the spoken lines to fit the shots' order: only `line`, `speaker` and `begins` can
// change. `changed` names, for each shot that moved, the keys that did ({} when nothing did).
// Nothing is charged. When the writer's answer does not fit the shots nothing is saved and it
// answers 502. 404 for a reel that is not this brand's; 409 unless the board is ready with no
// clip being made, or when the board went busy before the save.

export async function POST(req: Request, { params }: Ctx) {
  return withClient(req, params, { need: "generate" }, (clientId, _client, caller, orgId) =>
    withTryCatch(FLOW_FAILED, async () => {
      const { reelId } = await params;
      if (!z.uuid().safeParse(reelId).success) return apiError("Not found", 404);

      const found = await getReelForRun(reelId);
      if (!found || found.reel.clientId !== clientId) return apiError("Not found", 404);
      const { reel } = found;
      if (!canEditShots(reel)) return apiError(BOARD_NOT_READY, 409);

      const input = await scriptInput(reel);
      if (!input) return apiError(FLOW_FAILED, 502);
      let list;
      try {
        list = await flowReel(input, { recordFor: { orgId, clientId, userId: caller.userId } });
      } catch {
        return apiError(FLOW_FAILED, 502);
      }
      const changed: Record<string, ShotTextKey[]> = {};
      for (const c of list) {
        const keys = Object.keys(c.changes) as ShotTextKey[];
        if (keys.length > 0) changed[c.shotId] = keys;
      }
      if (Object.keys(changed).length === 0) return apiOk({ ok: true, changed });

      const outcome = await saveShotsChanges(clientId, reelId, list);
      if (outcome === "busy") return apiError(REEL_BUSY, 409);
      if (outcome === "missing") return apiError("Not found", 404);
      return apiOk({ ok: true, changed });
    }),
  );
}
