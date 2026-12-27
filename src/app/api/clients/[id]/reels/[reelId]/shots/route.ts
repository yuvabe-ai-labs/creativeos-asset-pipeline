import * as z from "zod";
import { apiError, apiOk, withClient, withTryCatch } from "@/lib/api/route-helpers";
import { NO_PRICE_MESSAGE } from "@/lib/ai-models/run-price";
import { availableCredits } from "@/lib/billing/available";
import { creditLimitError } from "@/lib/billing/credit-limit-error";
import { getReelForRun, insertReelShot, ReelShotsChangedError, setReelShots } from "@/lib/db/reels";
import { writeShot } from "@/lib/reels/board/add";
import { sketchPrice } from "@/lib/reels/board/price";
import { scriptInput } from "@/lib/reels/board/run";
import { startDraw } from "@/lib/reels/board/start";
import { BOARD_NOT_READY, NOTE_MAX, SHOT_ADD_FAILED, SHOTS_CHANGED } from "@/lib/reels/constants";
import { canEditShots } from "@/lib/reels/rules";

type Ctx = { params: Promise<{ id: string; reelId: string }> };

// POST /api/clients/:id/reels/:reelId/shots { at, note } → 202 { ok: true, shotId }
// Adds a shot from a note, at place `at` (0 = first, the shot count = last). The shot is written
// from the note, inserted, and its sketch drawn, charged as one sketch to whoever presses and
// checked against the credits left before anything is written. A note that can't be followed
// answers 422 with the reason and nothing is written. When the sketch can't be started the shot
// is kept (the board shows it with "Draw") and the answer is still 202.
//
// PUT /api/clients/:id/reels/:reelId/shots { order: uuid[] } → 200 { ok: true }
// Sets the shots' order. `order` must name every shot of the reel once, or it answers 409
// SHOTS_CHANGED and writes nothing. Nothing is charged.
//
// Both answer 404 for a reel that is not this brand's, and 409 unless the board is ready with
// no clip being made.

const isUuid = (v: string) => z.uuid().safeParse(v).success;
const addSchema = z.object({ at: z.number().int().min(0), note: z.string().trim().min(1).max(NOTE_MAX) });
const orderSchema = z.object({ order: z.array(z.uuid()).min(1) });

export async function POST(req: Request, { params }: Ctx) {
  return withClient(req, params, { need: "generate" }, (clientId, _client, caller, orgId) =>
    withTryCatch(SHOT_ADD_FAILED, async () => {
      const { reelId } = await params;
      if (!isUuid(reelId)) return apiError("Not found", 404);
      const parsed = addSchema.safeParse(await req.json().catch(() => null));
      if (!parsed.success) return apiError("That can't be added.", 400);
      const { at, note } = parsed.data;

      const [found, left] = await Promise.all([getReelForRun(reelId), availableCredits(orgId)]);
      if (!found || found.reel.clientId !== clientId) return apiError("Not found", 404);
      const { reel } = found;
      if (!canEditShots(reel)) return apiError(BOARD_NOT_READY, 409);
      if (at > reel.shots.length) return apiError("That can't be added.", 400);

      const price = await sketchPrice(reel.pictureCount);
      if (price === null) return apiError(NO_PRICE_MESSAGE, 502);
      if (left !== null && price > left) return apiError(creditLimitError("short").message, 402);

      const input = await scriptInput(reel);
      if (!input) return apiError(SHOT_ADD_FAILED, 502);
      const written = await writeShot(input, at, note, { recordFor: { orgId, clientId, userId: caller.userId } });
      if ("refused" in written) return apiError(written.refused, 422);

      // The model call took a while: look at the board again, so a shot added, removed or moved, or a
      // clip started, meanwhile is neither lost nor written over.
      const fresh = await getReelForRun(reelId);
      if (!fresh || fresh.reel.clientId !== clientId) return apiError("Not found", 404);
      if (!canEditShots(fresh.reel)) return apiError(BOARD_NOT_READY, 409);
      const ids = fresh.reel.shots.map((s) => s.id);
      const shotId = await insertReelShot({ orgId: fresh.orgId, reelId, at: Math.min(at, ids.length), text: written.text, ids });
      try {
        await startDraw({ clientId, reelId, userId: caller.userId, shotIds: [shotId] });
      } catch {
        // The shot is on the board without a sketch; "Draw" starts it.
      }
      return apiOk({ ok: true, shotId }, 202);
    }),
  );
}

export async function PUT(req: Request, { params }: Ctx) {
  return withClient(req, params, { need: "edit" }, (clientId) =>
    withTryCatch("Could not save that.", async () => {
      const { reelId } = await params;
      if (!isUuid(reelId)) return apiError("Not found", 404);
      const parsed = orderSchema.safeParse(await req.json().catch(() => null));
      if (!parsed.success) return apiError("That can't be saved.", 400);
      const { order } = parsed.data;

      const found = await getReelForRun(reelId);
      if (!found || found.reel.clientId !== clientId) return apiError("Not found", 404);
      const { reel } = found;
      if (!canEditShots(reel)) return apiError(BOARD_NOT_READY, 409);

      // A list that misses a shot, names one twice or names one that is gone is stale: refuse it,
      // never let the write drop the shots it leaves out.
      const current = reel.shots.map((s) => s.id);
      const known = new Set(current);
      if (order.length !== current.length || new Set(order).size !== order.length || !order.every((id) => known.has(id))) {
        return apiError(SHOTS_CHANGED, 409);
      }
      if (order.every((id, i) => id === current[i])) return apiOk({ ok: true });
      try {
        await setReelShots(reelId, order);
      } catch (e) {
        if (e instanceof ReelShotsChangedError) return apiError(SHOTS_CHANGED, 409);
        throw e;
      }
      return apiOk({ ok: true });
    }),
  );
}
