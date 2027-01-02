import * as z from "zod";
import { apiError, apiOk, withClient, withTryCatch } from "@/lib/api/route-helpers";
import { NO_PRICE_MESSAGE } from "@/lib/ai-models/run-price";
import { availableCredits } from "@/lib/billing/available";
import { creditLimitError } from "@/lib/billing/credit-limit-error";
import { getReelForRun, saveShotChanges } from "@/lib/db/reels";
import { changeShot } from "@/lib/reels/board/change";
import { sketchPrice } from "@/lib/reels/board/price";
import { scriptInput } from "@/lib/reels/board/run";
import { ReelBusyError, startDraw } from "@/lib/reels/board/start";
import { CLIP_BUSY, NOTE_FAILED, NOTE_MAX, REEL_BUSY, REEL_WRITING } from "@/lib/reels/constants";
import type { ShotTextKey } from "@/lib/reels/schema";
import { isReelBusy, isReelLive } from "@/lib/reels/rules";

type Ctx = { params: Promise<{ id: string; reelId: string }> };

// POST /api/clients/:id/reels/:reelId/draw { shotId?, only?: "missing", note? } → 202 { ok: true, changed }
// Draws sketches again: one shot, the shots without a sketch (Try again), or the whole board.
// Charged to whoever presses, and checked against the credits left before anything is drawn.
// With a note (one shot only, D703) that shot's words are rewritten first and `changed` names the
// ones that moved; a note that can't be followed answers 422 with the reason, and nothing is
// changed, drawn or charged.

const bodySchema = z.object({ shotId: z.uuid().optional(), only: z.literal("missing").optional(), note: z.string().trim().max(NOTE_MAX).optional() });

export async function POST(req: Request, { params }: Ctx) {
  return withClient(req, params, { need: "generate" }, (clientId, _client, caller, orgId) =>
    withTryCatch("Could not draw the board. Try again.", async () => {
      const { reelId } = await params;
      const parsed = bodySchema.safeParse(await req.json().catch(() => ({})));
      if (!z.uuid().safeParse(reelId).success) return apiError("Not found", 404);
      if (!parsed.success) return apiError("That can't be drawn.", 400);
      const { shotId, only } = parsed.data;
      const note = parsed.data.note ?? "";
      if (note && !shotId) return apiError("That can't be drawn.", 400);

      const [found, left] = await Promise.all([getReelForRun(reelId), availableCredits(orgId)]);
      if (!found || found.reel.clientId !== clientId) return apiError("Not found", 404);
      const { reel } = found;
      // getReelForRun carries the reel's clips: a clip being made locks the board (D708).
      if (isReelBusy(reel)) return apiError(isReelLive(reel) ? REEL_BUSY : CLIP_BUSY, 409);
      const shot = shotId ? reel.shots.find((s) => s.id === shotId) : undefined;
      if (shotId && !shot) return apiError("Not found", 404);
      if (note && shot && shot.text.seconds === 0) return apiError(REEL_WRITING, 409);

      const count = shotId ? 1 : only ? reel.shots.filter((s) => s.sketch.status !== "ready").length : reel.shots.length;
      // The reel's count: its person's picture is one of the pictures a sketch is drawn from.
      const perSketch = await sketchPrice(reel.pictureCount);
      if (perSketch === null) return apiError(NO_PRICE_MESSAGE, 502);
      if (left !== null && count * perSketch > left) return apiError(creditLimitError("short").message, 402);

      // The note first: a refusal stops here, with the reel untouched.
      let changed: ShotTextKey[] = [];
      if (note && shot) {
        const input = await scriptInput(reel);
        if (!input) return apiError(NOTE_FAILED, 502);
        const change = await changeShot(shot, note, input, { recordFor: { orgId, clientId, userId: caller.userId } });
        if ("refused" in change) return apiError(change.refused, 422);
        changed = Object.keys(change.changes) as ShotTextKey[];
        if (changed.length > 0 && (await saveShotChanges(clientId, reelId, shot.id, change.changes)) !== "saved") return apiError(REEL_BUSY, 409);
      }

      try {
        // A note that changed words redraws after the sketch it replaces, so the rest stays where it was (D750).
        const noted = shot && changed.length > 0 ? { shotId: shot.id, changed } : null;
        await startDraw({ clientId, reelId, userId: caller.userId, shotIds: shotId ? [shotId] : only ? "missing" : "all", ...(noted ? { noted } : {}) });
      } catch (e) {
        if (e instanceof ReelBusyError) return apiError(REEL_BUSY, 409);
        throw e;
      }
      return apiOk({ ok: true, changed }, 202);
    }),
  );
}
