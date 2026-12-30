import * as z from "zod";
import { apiError, apiOk, withClient, withTryCatch } from "@/lib/api/route-helpers";
import { CLIP_BUSY, FINISH_BUSY, FINISH_DONE, FINISH_FAILED, FINISH_WIDE } from "@/lib/reels/constants";
import { startFinishOfNewest, type FinishPress } from "@/lib/reels/finish/start";

type Ctx = { params: Promise<{ id: string; reelId: string }> };

// POST /api/clients/:id/reels/:reelId/finish → 202 { started: true }
// Try again (D723): finishes the reel's newest clip once more after a finish that failed. Nothing
// is charged and no clip is made. The first finish needs no request: it starts when the clip is made.

const REFUSED: Record<Exclude<FinishPress, "started">, [message: string, status: number]> = {
  busy: [FINISH_BUSY, 409],
  making: [CLIP_BUSY, 409],
  wide: [FINISH_WIDE, 409],
  done: [FINISH_DONE, 409],
  missing: ["Not found", 404],
  "no-clip": ["Not found", 404],
};

export async function POST(req: Request, { params }: Ctx) {
  return withClient(req, params, { need: "generate" }, (clientId, _client, _caller, orgId) =>
    withTryCatch(FINISH_FAILED, async () => {
      const { reelId } = await params;
      if (!z.uuid().safeParse(reelId).success) return apiError("Not found", 404);
      let result: FinishPress;
      try {
        result = await startFinishOfNewest({ orgId, clientId, reelId });
      } catch (e) {
        // The raw reason (the task service, the database) is for the log; the person reads one plain line.
        console.error("[reel-finish] Try again could not start the finish", { reelId, error: e instanceof Error ? e.message : e });
        return apiError(FINISH_FAILED, 500);
      }
      if (result === "started") return apiOk({ started: true }, 202);
      return apiError(...REFUSED[result]);
    }));
}
