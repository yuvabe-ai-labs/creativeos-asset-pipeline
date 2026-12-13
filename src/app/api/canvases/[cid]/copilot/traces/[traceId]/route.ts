import { z } from "zod";
import { apiError, apiOk, withCanvas, withTryCatch } from "@/lib/api/route-helpers";
import { getTurnTrace } from "@/lib/db/copilot-traces";

type Ctx = { params: Promise<{ cid: string; traceId: string }> };

// GET /api/canvases/:cid/copilot/traces/:traceId — one copilot turn's whole trace (D521). Only a
// trace of this canvas: one of another canvas reads as gone.
export async function GET(req: Request, { params }: Ctx) {
  const { cid, traceId } = await params;
  return withCanvas(req, Promise.resolve({ id: cid }), { need: "view" }, async (canvasId, canvas) =>
    withTryCatch("The trace could not be loaded.", async () => {
      if (!z.string().uuid().safeParse(traceId).success) return apiError("That is not a trace.", 400);
      const found = await getTurnTrace(canvas.client_id, traceId, canvasId);
      if (!found) return apiError("That trace is gone.", 404);
      return apiOk(found);
    }),
  );
}
