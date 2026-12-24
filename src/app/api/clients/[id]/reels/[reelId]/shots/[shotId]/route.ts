import * as z from "zod";
import { apiError, apiOk, withClient, withTryCatch } from "@/lib/api/route-helpers";
import { reelClipMaking, saveShotText } from "@/lib/db/reels";
import { CLIP_BUSY, REEL_LIMITS, REEL_WRITING, SHOT_TEXT_KEYS, SHOT_TEXT_MAX } from "@/lib/reels/constants";

type Ctx = { params: Promise<{ id: string; reelId: string; shotId: string }> };

// PATCH /api/clients/:id/reels/:reelId/shots/:shotId { key, value } → { ok: true }
// Changes one of a shot's words. A shot's label and its job are the concept's and are never
// changed here; neither is anything about its sketch.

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
