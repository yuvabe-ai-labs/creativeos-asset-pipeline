import * as z from "zod";
import { apiError, apiOk, withClient, withTryCatch } from "@/lib/api/route-helpers";
import { CLIP_MODEL_IDS, CLIP_SHAPES } from "@/lib/reels/clip/models";
import { logClip } from "@/lib/reels/clip/log";
import { ClipRefused, startClip } from "@/lib/reels/clip/start";

type Ctx = { params: Promise<{ id: string; reelId: string }> };

// POST /api/clients/:id/reels/:reelId/clip { modelId, shape, resolution?, avatar, skipped, mock? } → 202 { clipId }
// Make it, and Try again (D708): makes one clip of the reel's whole board, charged to whoever
// presses. Every refusal comes back with its sentence before anything is recorded or reserved;
// `clipId` is the run's id, which becomes the clip's.

const SKIPPED_MAX = 12;
const SHAPES = [CLIP_SHAPES[0].id, CLIP_SHAPES[1].id] as const;
const bodySchema = z.object({
  modelId: z.enum(CLIP_MODEL_IDS),
  shape: z.enum(SHAPES),
  // Checked against the model's own resolutions when the clip is priced.
  resolution: z.string().min(1).max(12).optional(),
  avatar: z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("avatar"), avatarId: z.uuid() }),
    z.object({ kind: z.literal("picture"), url: z.url() }),
  ]).nullable(),
  skipped: z.array(z.url()).max(SKIPPED_MAX),
  mock: z.boolean().optional(),
});

export async function POST(req: Request, { params }: Ctx) {
  return withClient(req, params, { need: "generate" }, (clientId, _client, caller, orgId) =>
    withTryCatch("Could not make the clip. Try again.", async () => {
      const { reelId } = await params;
      if (!z.uuid().safeParse(reelId).success) return apiError("Not found", 404);
      const parsed = bodySchema.safeParse(await req.json().catch(() => null));
      if (!parsed.success) return apiError("That clip can't be made.", 400);
      const { mock, ...body } = parsed.data;
      try {
        const { clipId } = await startClip({
          orgId, clientId, reelId, userId: caller.userId, userEmail: caller.email, body, mock: mock === true,
        });
        return apiOk({ clipId }, 202);
      } catch (e) {
        if (e instanceof ClipRefused) {
          logClip("refused, nothing made", { reelId, status: e.status, reason: e.message });
          return apiError(e.message, e.status);
        }
        console.error("[reel-clip] the press failed with an error", { reelId, error: e instanceof Error ? e.message : e });
        throw e;
      }
    }),
  );
}
