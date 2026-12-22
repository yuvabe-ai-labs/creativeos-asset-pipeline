import * as z from "zod";
import { apiError, apiOk, withClient, withTryCatch } from "@/lib/api/route-helpers";
import { getProductReadStatus } from "@/lib/products/read/status";

// GET /api/clients/:id/products/readings/:jobId → { status, phase, error, read, pictures }
// What the Add product page polls while the details are filled in. 404 for a reading of another brand.
export async function GET(req: Request, { params }: { params: Promise<{ id: string; jobId: string }> }) {
  const { jobId } = await params;
  return withClient(req, params, { need: "view" }, async (clientId) =>
    withTryCatch("Could not check on the reading.", async () => {
      // Not a uuid: no such reading, and the database is not asked (it would throw, and the page would poll a 500).
      if (!z.uuid().safeParse(jobId).success) return apiError("Not found", 404);
      const status = await getProductReadStatus(jobId, clientId);
      return status ? apiOk(status) : apiError("Not found", 404);
    }),
  );
}
