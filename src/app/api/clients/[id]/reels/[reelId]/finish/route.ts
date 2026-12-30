import * as z from "zod";
import { apiError, apiOk, withClient, withTryCatch } from "@/lib/api/route-helpers";
import { CAPTIONS_ALREADY_OFF, CAPTIONS_ALREADY_ON, CLIP_BUSY, FINISH_ACTIONS, FINISH_BUSY, FINISH_DONE, FINISH_FAILED, FINISH_NOT_STOPPED, FINISH_STOPPED, FINISH_WIDE } from "@/lib/reels/constants";
import { startFinishOfNewest, type FinishPress } from "@/lib/reels/finish/start";

type Ctx = { params: Promise<{ id: string; reelId: string }> };

// POST /api/clients/:id/reels/:reelId/finish { action? } → 202 { started: true }
// A press under the reel's newest clip. `retry` (the default: the board sent no body before D732)
// is Try again after a finish that failed (D723). `keep` and `captions-off` are the two ways out
// of a reel the check stopped, and `captions-on` undoes the second (D732). Nothing is charged, no
// clip is made, and the clip is never listened to again. The first finish needs no request: it
// starts when the clip is made.

const bodySchema = z.object({ action: z.enum(FINISH_ACTIONS).default("retry") });

const REFUSED: Record<Exclude<FinishPress, "started">, [message: string, status: number]> = {
  busy: [FINISH_BUSY, 409],
  making: [CLIP_BUSY, 409],
  wide: [FINISH_WIDE, 409],
  done: [FINISH_DONE, 409],
  stopped: [FINISH_STOPPED, 409],
  "not-stopped": [FINISH_NOT_STOPPED, 409],
  "captions-off-already": [CAPTIONS_ALREADY_OFF, 409],
  "captions-on-already": [CAPTIONS_ALREADY_ON, 409],
  missing: ["Not found", 404],
  "no-clip": ["Not found", 404],
};

export async function POST(req: Request, { params }: Ctx) {
  return withClient(req, params, { need: "generate" }, (clientId, _client, _caller, orgId) =>
    withTryCatch(FINISH_FAILED, async () => {
      const { reelId } = await params;
      if (!z.uuid().safeParse(reelId).success) return apiError("Not found", 404);
      const body = bodySchema.safeParse((await req.json().catch(() => null)) ?? {});
      if (!body.success) return apiError("Unknown action", 400);
      let result: FinishPress;
      try {
        result = await startFinishOfNewest({ orgId, clientId, reelId }, body.data.action);
      } catch (e) {
        // The raw reason (the task service, the database) is for the log; the person reads one plain line.
        console.error("[reel-finish] could not start the finish", { reelId, action: body.data.action, error: e instanceof Error ? e.message : e });
        return apiError(FINISH_FAILED, 500);
      }
      if (result === "started") return apiOk({ started: true }, 202);
      return apiError(...REFUSED[result]);
    }));
}
