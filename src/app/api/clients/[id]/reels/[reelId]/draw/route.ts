import * as z from "zod";
import { apiError, apiOk, withClient, withTryCatch } from "@/lib/api/route-helpers";
import { NO_PRICE_MESSAGE } from "@/lib/ai-models/run-price";
import { availableCredits } from "@/lib/billing/available";
import { creditLimitError } from "@/lib/billing/credit-limit-error";
import { getReelForRun } from "@/lib/db/reels";
import { sketchPrice } from "@/lib/reels/board/price";
import { ReelBusyError, startDraw } from "@/lib/reels/board/start";
import { REEL_BUSY } from "@/lib/reels/constants";
import { isReelLive } from "@/lib/reels/rules";

type Ctx = { params: Promise<{ id: string; reelId: string }> };

// POST /api/clients/:id/reels/:reelId/draw { shotId? , only?: "missing" } → 202 { ok: true }
// Draws sketches again: one shot, the shots without a sketch (Try again), or the whole board.
// Charged to whoever presses, and checked against the credits left before anything is drawn.

const bodySchema = z.object({ shotId: z.uuid().optional(), only: z.literal("missing").optional() });

export async function POST(req: Request, { params }: Ctx) {
  return withClient(req, params, { need: "generate" }, (clientId, _client, caller, orgId) =>
    withTryCatch("Could not draw the board. Try again.", async () => {
      const { reelId } = await params;
      const parsed = bodySchema.safeParse(await req.json().catch(() => ({})));
      if (!z.uuid().safeParse(reelId).success) return apiError("Not found", 404);
      if (!parsed.success) return apiError("That can't be drawn.", 400);
      const { shotId, only } = parsed.data;

      const [found, left] = await Promise.all([getReelForRun(reelId), availableCredits(orgId)]);
      if (!found || found.reel.clientId !== clientId) return apiError("Not found", 404);
      const { reel, pictures } = found;
      if (isReelLive(reel)) return apiError(REEL_BUSY, 409);
      if (shotId && !reel.shots.some((s) => s.id === shotId)) return apiError("Not found", 404);

      const count = shotId ? 1 : only ? reel.shots.filter((s) => s.sketch.status !== "ready").length : reel.shots.length;
      const perSketch = await sketchPrice(pictures.length);
      if (perSketch === null) return apiError(NO_PRICE_MESSAGE, 502);
      if (left !== null && count * perSketch > left) return apiError(creditLimitError("short").message, 402);

      try {
        await startDraw({ clientId, reelId, userId: caller.userId, shotIds: shotId ? [shotId] : only ? "missing" : "all" });
      } catch (e) {
        if (e instanceof ReelBusyError) return apiError(REEL_BUSY, 409);
        throw e;
      }
      return apiOk({ ok: true }, 202);
    }),
  );
}
