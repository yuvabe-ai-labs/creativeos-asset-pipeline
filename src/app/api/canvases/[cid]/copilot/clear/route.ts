import { z } from "zod";
import { apiError, apiOk, withCanvas, withTryCatch } from "@/lib/api/route-helpers";
import { lockRefusal } from "@/lib/canvas-copilot/lock";
import { clearCanvasMessages } from "@/lib/db/canvas-copilot-messages";
import { getCanvasLockHolder } from "@/lib/db/canvas-lock";

type Ctx = { params: Promise<{ cid: string }> };

const bodySchema = z.object({ sessionId: z.string().min(1).max(200) });

// POST /api/canvases/:cid/copilot/clear — "Clear chat" (D609). Marks every message of this canvas's
// thread as cleared, for everyone on the canvas: never shown or read by the copilot again, but kept for
// evals. Only the session that holds the canvas may, like every other copilot write (spec §11).
export async function POST(req: Request, { params }: Ctx) {
  const { cid } = await params;
  return withCanvas(req, Promise.resolve({ id: cid }), { need: "generate" }, async (canvasId) =>
    withTryCatch("Could not clear the chat.", async () => {
      const body = bodySchema.safeParse(await req.json().catch(() => null));
      if (!body.success) return apiError("That is not a request to clear.", 400);
      const refused = lockRefusal(await getCanvasLockHolder(canvasId), body.data.sessionId);
      if (refused) return refused;

      await clearCanvasMessages(canvasId);
      return apiOk({ messages: [] });
    }),
  );
}
