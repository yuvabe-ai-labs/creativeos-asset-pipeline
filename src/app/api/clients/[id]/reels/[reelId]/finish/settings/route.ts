import * as z from "zod";
import { apiError, apiOk, withClient } from "@/lib/api/route-helpers";
import { setReelFinishSettings } from "@/lib/db/reels";
import { CAPTION_STYLES, END_CARDS, FINISH_SETTINGS_FAILED, TRANSITIONS } from "@/lib/reels/constants";

type Ctx = { params: Promise<{ id: string; reelId: string }> };

// PUT /api/clients/:id/reels/:reelId/finish/settings { captionStyle, transitions, endCard?, useName? } → 200 { settings }
// A press on a caption style, transition or end card tile, or on skipping the logo (D734, D739, D740): the reel remembers its whole settings at
// once, so they survive closing the page and a colleague sees them. Nothing is made and nothing is charged: the finished file keeps its
// look until Finish again is pressed. The end card's two may be left out, and are then kept as they
// are: a page opened before end cards sends neither.

const bodySchema = z.object({ captionStyle: z.enum(CAPTION_STYLES), transitions: z.array(z.enum(TRANSITIONS)).max(TRANSITIONS.length),
  endCard: z.enum(END_CARDS).optional(), useName: z.boolean().optional() });

export async function PUT(req: Request, { params }: Ctx) {
  return withClient(req, params, { need: "generate" }, async (clientId) => {
    const { reelId } = await params;
    if (!z.uuid().safeParse(reelId).success) return apiError("Not found", 404);
    const body = bodySchema.safeParse(await req.json().catch(() => null));
    if (!body.success) return apiError("Unknown setting", 400);
    // Each tile once, in the tiles' order.
    const transitions = TRANSITIONS.filter((kind) => body.data.transitions.includes(kind));
    try {
      const settings = await setReelFinishSettings(clientId, reelId, { ...body.data, transitions });
      return settings ? apiOk({ settings }) : apiError("Not found", 404);
    } catch (e) {
      // The raw reason is for the log; the person reads one plain line.
      console.error("[reel-finish] could not save the settings", { reelId, error: e instanceof Error ? e.message : e });
      return apiError(FINISH_SETTINGS_FAILED, 500);
    }
  });
}
