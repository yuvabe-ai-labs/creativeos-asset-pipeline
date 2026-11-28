import { z } from "zod";
import { apiError, apiOk, withCanvas, withTryCatch } from "@/lib/api/route-helpers";
import { guidedNoteLine, guidedNoteSchema } from "@/lib/canvas-copilot/instructions";
import { lockRefusal } from "@/lib/canvas-copilot/lock";
import { insertCanvasMessages, listCanvasMessages } from "@/lib/db/canvas-copilot-messages";
import { getCanvasLockHolder } from "@/lib/db/canvas-lock";

type Ctx = { params: Promise<{ cid: string }> };

const bodySchema = z.object({ sessionId: z.string().min(1).max(200), note: guidedNoteSchema });

// POST /api/canvases/:cid/copilot/notes — a guided run left a step in the thread (D575). The server
// words the line from the note, so the browser never sends free text into an assistant message.
export async function POST(req: Request, { params }: Ctx) {
  const { cid } = await params;
  return withCanvas(req, Promise.resolve({ id: cid }), { need: "generate" }, async (canvasId, canvas, caller) =>
    withTryCatch("Could not save the note.", async () => {
      const body = bodySchema.safeParse(await req.json().catch(() => null));
      if (!body.success) return apiError("That is not a note.", 400);
      const refused = lockRefusal(await getCanvasLockHolder(canvasId), body.data.sessionId);
      if (refused) return refused;

      const { note } = body.data;
      await insertCanvasMessages(canvas.client_id, canvasId, caller.userId, [{ role: "assistant", content: guidedNoteLine(note), card: note }]);
      return apiOk({ messages: await listCanvasMessages(canvasId) });
    }),
  );
}
