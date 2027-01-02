import * as z from "zod";
import { apiError, apiOk, withClient } from "@/lib/api/route-helpers";
import { setReelEndWords } from "@/lib/db/reels";
import { END_WORDS_FAILED } from "@/lib/reels/constants";
import { END_LIMITS, cleanEndWords } from "../../../../../../../../../public/reel-finish/end.mjs";

type Ctx = { params: Promise<{ id: string; reelId: string }> };

// PUT /api/clients/:id/reels/:reelId/finish/end-card { line, button, where } → 200 { words }
// The end card's words as a person typed them (D740), all three at once. Nothing is made and nothing
// is charged: the finished file keeps its words until Finish again is pressed. An empty word is
// left off the card; one past its limit is refused, never cut short.

const bodySchema = z.object({
  line: z.string().max(END_LIMITS.line), button: z.string().max(END_LIMITS.button), where: z.string().max(END_LIMITS.where),
});

export async function PUT(req: Request, { params }: Ctx) {
  return withClient(req, params, { need: "generate" }, async (clientId) => {
    const { reelId } = await params;
    if (!z.uuid().safeParse(reelId).success) return apiError("Not found", 404);
    const body = bodySchema.safeParse(await req.json().catch(() => null));
    const words = body.success ? cleanEndWords(body.data) : null;
    if (!words) return apiError("Those words cannot be used", 400);
    try {
      const kept = await setReelEndWords(clientId, reelId, words);
      return kept ? apiOk({ words: kept }) : apiError("Not found", 404);
    } catch (e) {
      // The raw reason is for the log; the person reads one plain line.
      console.error("[reel-finish] could not save the end card's words", { reelId, error: e instanceof Error ? e.message : e });
      return apiError(END_WORDS_FAILED, 500);
    }
  });
}
