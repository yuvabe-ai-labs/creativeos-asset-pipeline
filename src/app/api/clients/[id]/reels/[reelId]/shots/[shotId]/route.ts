import * as z from "zod";
import { apiError, apiOk, withClient, withTryCatch } from "@/lib/api/route-helpers";
import { getReelForRun, reelClipMaking, ReelShotsChangedError, saveShotText, setReelShots, setReelStatus } from "@/lib/db/reels";
import { BOARD_NOT_READY, CLIP_BUSY, REEL_LIMITS, REEL_WRITING, SHOTS_CHANGED, SHOT_TEXT_KEYS, SHOT_LAST, SHOT_TEXT_MAX } from "@/lib/reels/constants";
import { canRemoveShot } from "@/lib/reels/rules";

type Ctx = { params: Promise<{ id: string; reelId: string; shotId: string }> };

// PATCH /api/clients/:id/reels/:reelId/shots/:shotId { key, value } → { ok: true }
// Changes one of a shot's words. A shot's label and its job are the concept's and are never
// changed here; neither is anything about its sketch.
//
// DELETE /api/clients/:id/reels/:reelId/shots/:shotId → 200 { ok: true }
// Removes a shot; the others keep their words and their order. A reel keeps at least one shot
// (409 SHOT_LAST); 409 unless the board is ready with no clip being made; 404 for a shot or
// reel that is not this brand's. Nothing is refunded.

const isUuid = (v: string) => z.uuid().safeParse(v).success;
const bodySchema = z.union([
  z.object({ key: z.literal("seconds"), value: z.number().int().min(1).max(REEL_LIMITS.seconds) }),
  z.object({ key: z.enum(SHOT_TEXT_KEYS), value: z.string().trim().max(SHOT_TEXT_MAX) }),
]);

export async function PATCH(req: Request, { params }: Ctx) {
  return withClient(req, params, { need: "edit" }, (clientId) =>
    withTryCatch("Could not save that.", async () => {
      const { reelId, shotId } = await params;
      if (!isUuid(reelId) || !isUuid(shotId)) return apiError("Not found", 404);
      const parsed = bodySchema.safeParse(await req.json().catch(() => null));
      if (!parsed.success) return apiError("That can't be saved.", 400);
      // A clip being made locks the board (D708); the board's own writing is decided by the save.
      const making = await reelClipMaking(clientId, reelId);
      if (making === null) return apiError("Not found", 404);
      if (making) return apiError(CLIP_BUSY, 409);
      const outcome = await saveShotText(clientId, reelId, shotId, parsed.data.key, parsed.data.value);
      if (outcome === "busy") return apiError(REEL_WRITING, 409);
      return outcome === "saved" ? apiOk({ ok: true }) : apiError("Not found", 404);
    }),
  );
}

export async function DELETE(req: Request, { params }: Ctx) {
  return withClient(req, params, { need: "edit" }, (clientId) =>
    withTryCatch("Could not remove that shot.", async () => {
      const { reelId, shotId } = await params;
      if (!isUuid(reelId) || !isUuid(shotId)) return apiError("Not found", 404);
      const found = await getReelForRun(reelId);
      if (!found || found.reel.clientId !== clientId) return apiError("Not found", 404);
      const { reel } = found;
      if (!reel.shots.some((s) => s.id === shotId)) return apiError("Not found", 404);
      // Also on a board that needs a fix: a shot whose sketch won't draw can be taken out (D721).
      if (!canRemoveShot(reel)) return apiError(BOARD_NOT_READY, 409);
      if (reel.shots.length <= 1) return apiError(SHOT_LAST, 409);
      const left = reel.shots.filter((s) => s.id !== shotId);
      try {
        await setReelShots(reelId, left.map((s) => s.id), shotId);
      } catch (e) {
        if (e instanceof ReelShotsChangedError) return apiError(SHOTS_CHANGED, 409);
        throw e;
      }
      // The shot that needed the fix is gone: with every sketch left drawn, the board is ready again.
      if (reel.status === "failed" && left.every((s) => s.sketch.status === "ready")) await setReelStatus(reelId, "ready");
      return apiOk({ ok: true });
    }),
  );
}
