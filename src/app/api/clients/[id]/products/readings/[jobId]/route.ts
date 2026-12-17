import { apiError, apiOk, withClient, withTryCatch } from "@/lib/api/route-helpers";
import { getProductReadStatus } from "@/lib/products/read/status";

// GET /api/clients/:id/products/readings/:jobId → { status, phase, error, read, pictures }
// What the Add product page polls while the details are filled in. 404 for a reading of another brand.
export async function GET(req: Request, { params }: { params: Promise<{ id: string; jobId: string }> }) {
  const { jobId } = await params;
  return withClient(req, params, { need: "view" }, async (clientId) =>
    withTryCatch("Could not check on the reading.", async () => {
      const status = await getProductReadStatus(jobId, clientId);
      return status ? apiOk(status) : apiError("Not found", 404);
    }),
  );
}
