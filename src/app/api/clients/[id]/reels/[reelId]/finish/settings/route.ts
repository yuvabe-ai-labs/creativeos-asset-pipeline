import * as z from "zod";
import { apiError, apiOk, withClient } from "@/lib/api/route-helpers";
import { setReelFinishSettings } from "@/lib/db/reels";
import { CAPTION_STYLES, DEFAULT_TRANSITIONS, FINISH_SETTINGS_FAILED } from "@/lib/reels/constants";

type Ctx = { params: Promise<{ id: string; reelId: string }> };

// PUT /api/clients/:id/reels/:reelId/finish/settings { captionStyle } → 200 { settings }
// A press on a caption style tile (D734): the reel remembers it at once, so it survives closing the
// page and a colleague sees it. Nothing is made and nothing is charged: the finished file keeps its
// look until Finish again is pressed.

const bodySchema = z.object({ captionStyle: z.enum(CAPTION_STYLES) });

export async function PUT(req: Request, { params }: Ctx) {
  return withClient(req, params, { need: "generate" }, async (clientId) => {
    const { reelId } = await params;
    if (!z.uuid().safeParse(reelId).success) return apiError("Not found", 404);
    const body = bodySchema.safeParse(await req.json().catch(() => null));
    if (!body.success) return apiError("Unknown caption style", 400);
    try {
      const settings = await setReelFinishSettings(clientId, reelId, { ...body.data, transitions: DEFAULT_TRANSITIONS });
      return settings ? apiOk({ settings }) : apiError("Not found", 404);
    } catch (e) {
      // The raw reason is for the log; the person reads one plain line.
      console.error("[reel-finish] could not save the settings", { reelId, error: e instanceof Error ? e.message : e });
      return apiError(FINISH_SETTINGS_FAILED, 500);
    }
  });
}
