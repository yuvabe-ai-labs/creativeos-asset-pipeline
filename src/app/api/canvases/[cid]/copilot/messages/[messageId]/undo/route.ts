import { z } from "zod";
import { apiError, apiOk, withCanvas, withTryCatch } from "@/lib/api/route-helpers";
import { lockRefusal } from "@/lib/canvas-copilot/lock";
import { getCanvasMessage, setCanvasMessageCard } from "@/lib/db/canvas-copilot-messages";
import { getCanvasLockHolder } from "@/lib/db/canvas-lock";

type Ctx = { params: Promise<{ cid: string; messageId: string }> };

const bodySchema = z.object({ sessionId: z.string().min(1).max(200), index: z.number().int().min(0) });

// POST /api/canvases/:cid/copilot/messages/:messageId/undo — the browser has put a field back (D574);
// this only records it, so Undo is offered once and survives a reload.
export async function POST(req: Request, { params }: Ctx) {
  const { cid, messageId } = await params;
  return withCanvas(req, Promise.resolve({ id: cid }), { need: "generate" }, async (canvasId) =>
    withTryCatch("Could not record the undo.", async () => {
      const body = bodySchema.safeParse(await req.json().catch(() => null));
      if (!body.success || !z.uuid().safeParse(messageId).success) return apiError("That is not an undo.", 400);
      const { sessionId, index } = body.data;
      // Independent reads, one round (rule 5); the lock still refuses before anything is written.
      const [holder, message] = await Promise.all([getCanvasLockHolder(canvasId), getCanvasMessage(canvasId, messageId)]);
      const refused = lockRefusal(holder, sessionId);
      if (refused) return refused;

      if (!message || message.card?.kind !== "canvas") return apiError("That change is gone.", 404);
      const { card } = message;
      const canUndo = card.instructions[index]?.kind === "set_field" && card.results?.[index]?.ok === true && !card.undone.includes(index);
      if (!canUndo) return apiError("Nothing to undo", 409);

      const next = { ...card, undone: [...card.undone, index] };
      await setCanvasMessageCard(canvasId, messageId, next);
      return apiOk({ message: { ...message, card: next } });
    }),
  );
}
