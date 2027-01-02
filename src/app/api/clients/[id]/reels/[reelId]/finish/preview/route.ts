import * as z from "zod";
import { apiError, apiOk, withClient } from "@/lib/api/route-helpers";
import { getClipScript, getFinishHeard } from "@/lib/db/reel-finishes";
import { getReel } from "@/lib/db/reels";
import { FINISH_PREVIEW_FAILED } from "@/lib/reels/constants";
import { previewOf } from "@/lib/reels/finish/preview";

type Ctx = { params: Promise<{ id: string; reelId: string }> };

// GET /api/clients/:id/reels/:reelId/finish/preview → 200 { versionId, clipUrl, words, ranked, look, transitions, end }
// What the board's preview draws for the reel's newest ready clip (D734): the caption words as the
// finished reel shows them, the clip's ranking of words to stress, what was found in it (D738) and
// its kept cuts and transition ranking (D739), which the page picks from with the tiles that are on. Read once per finish of a
// clip, never polled: the heard words are large, so they stay out of the board's own read (rule 8).
// `end` is its end card (D740): the reel's words, the brand's name and the address of its logo on this
// origin. The brand is the row withClient has already read, so the end card adds no query.
// 404 when there is nothing to preview: no ready upright clip, or a clip not listened to yet on a
// reel with no end card.

export async function GET(req: Request, { params }: Ctx) {
  return withClient(req, params, { need: "view" }, async (clientId, client) => {
    const { reelId } = await params;
    if (!z.uuid().safeParse(reelId).success) return apiError("Not found", 404);
    try {
      const reel = await getReel(clientId, reelId);
      if (!reel) return apiError("Not found", 404);
      const preview = await previewOf(reel, { name: client.name, logoUrl: client.logo_url }, { getHeard: getFinishHeard, getScript: getClipScript });
      return preview ? apiOk(preview) : apiError("Not found", 404);
    } catch (e) {
      // The raw reason is for the log; the person reads one plain line.
      console.error("[reel-finish] could not read the preview", { reelId, error: e instanceof Error ? e.message : e });
      return apiError(FINISH_PREVIEW_FAILED, 500);
    }
  });
}
