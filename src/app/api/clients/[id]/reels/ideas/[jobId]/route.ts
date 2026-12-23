import * as z from "zod";
import { apiError, apiOk, withClient, withTryCatch } from "@/lib/api/route-helpers";
import { getReelIdeasStatus } from "@/lib/reels/ideas/status";

type Ctx = { params: Promise<{ id: string; jobId: string }> };

// GET /api/clients/:id/reels/ideas/:jobId → { status, phase, error, ideas }
// Where a writing of ideas stands. Another brand's job reads as not found.

export async function GET(req: Request, { params }: Ctx) {
  return withClient(req, params, { need: "view" }, (clientId) =>
    withTryCatch("Could not check on the ideas.", async () => {
      const { jobId } = await params;
      if (!z.uuid().safeParse(jobId).success) return apiError("Not found", 404);
      const status = await getReelIdeasStatus(jobId, clientId);
      return status ? apiOk(status) : apiError("Not found", 404);
    }),
  );
}
