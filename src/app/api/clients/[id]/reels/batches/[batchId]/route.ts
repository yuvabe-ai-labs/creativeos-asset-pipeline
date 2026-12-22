import * as z from "zod";
import { apiError, apiOk, withClient, withTryCatch } from "@/lib/api/route-helpers";
import { listBatch } from "@/lib/db/reels";

type Ctx = { params: Promise<{ id: string; batchId: string }> };

// GET /api/clients/:id/reels/batches/:batchId → { reels }
// The reels started together, with their shots: what the rough boards page shows and follows.

export async function GET(req: Request, { params }: Ctx) {
  return withClient(req, params, { need: "view" }, (clientId) =>
    withTryCatch("Could not load the boards.", async () => {
      const { batchId } = await params;
      if (!z.uuid().safeParse(batchId).success) return apiError("Not found", 404);
      const reels = await listBatch(clientId, batchId);
      return reels.length ? apiOk({ reels }) : apiError("Not found", 404);
    }),
  );
}
