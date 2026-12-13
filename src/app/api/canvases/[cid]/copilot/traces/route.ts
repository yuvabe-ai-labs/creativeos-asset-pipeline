import { apiOk, withCanvas, withTryCatch } from "@/lib/api/route-helpers";
import { listTurnLines } from "@/lib/db/copilot-traces";
import { TRACE_KEEP_DAYS, TRACE_LIST_LIMIT } from "@/lib/journey/kb-copilot/constants";

type Ctx = { params: Promise<{ cid: string }> };

// GET /api/canvases/:cid/copilot/traces — this canvas's recent copilot turns, one line each, newest
// first (turn traces, D521). Mirrors the client's traces route, scoped to the canvas.
export async function GET(req: Request, { params }: Ctx) {
  const { cid } = await params;
  return withCanvas(req, Promise.resolve({ id: cid }), { need: "view" }, async (canvasId, canvas) =>
    withTryCatch("The turns could not be loaded.", async () => {
      const since = new Date(Date.now() - TRACE_KEEP_DAYS * 86_400_000).toISOString();
      return apiOk({ lines: await listTurnLines(canvas.client_id, since, TRACE_LIST_LIMIT, canvasId) });
    }),
  );
}
