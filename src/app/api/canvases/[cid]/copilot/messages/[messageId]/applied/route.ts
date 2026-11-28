import { z } from "zod";
import { apiError, apiOk, withCanvas, withTryCatch } from "@/lib/api/route-helpers";
import { instructionResultSchema } from "@/lib/canvas-copilot/instructions";
import { lockRefusal } from "@/lib/canvas-copilot/lock";
import { getCanvasMessage, setCanvasMessageCard } from "@/lib/db/canvas-copilot-messages";
import { getCanvasLockHolder } from "@/lib/db/canvas-lock";

type Ctx = { params: Promise<{ cid: string; messageId: string }> };

const bodySchema = z.object({ sessionId: z.string().min(1).max(200), results: z.array(instructionResultSchema).max(100) });

// POST /api/canvases/:cid/copilot/messages/:messageId/applied — the browser says what it did with a
// canvas card's instructions (D574). The first report wins; a card is never confirmed twice.
export async function POST(req: Request, { params }: Ctx) {
  const { cid, messageId } = await params;
  return withCanvas(req, Promise.resolve({ id: cid }), { need: "generate" }, async (canvasId) =>
    withTryCatch("Could not record what happened.", async () => {
      const body = bodySchema.safeParse(await req.json().catch(() => null));
      if (!body.success || !z.uuid().safeParse(messageId).success) return apiError("That is not a report.", 400);
      // Independent reads, one round (rule 5); the lock still refuses before anything is written.
      const [holder, message] = await Promise.all([getCanvasLockHolder(canvasId), getCanvasMessage(canvasId, messageId)]);
      const refused = lockRefusal(holder, body.data.sessionId);
      if (refused) return refused;

      if (!message || message.card?.kind !== "canvas") return apiError("That change is gone.", 404);
      const { card } = message;
      if (card.results !== null) return apiError("Already confirmed", 409);
      if (body.data.results.length !== card.instructions.length) return apiError("The results do not match the changes.", 400);

      const next = { ...card, results: body.data.results };
      await setCanvasMessageCard(canvasId, messageId, next);
      return apiOk({ message: { ...message, card: next } });
    }),
  );
}
