import * as z from "zod";
import { apiError, apiOk, withClient, withTryCatch } from "@/lib/api/route-helpers";
import { getProductPageStatus } from "@/lib/products/page/status";

// GET /api/clients/:id/products/pages/:jobId → { status, phase, error, url, pictures, hasWords }
// What the Add product screen polls while a product's page is read. The page's words are never
// sent. 404 for a page read of another brand.
export async function GET(req: Request, { params }: { params: Promise<{ id: string; jobId: string }> }) {
  const { jobId } = await params;
  return withClient(req, params, { need: "view" }, async (clientId) =>
    withTryCatch("Could not check on the page.", async () => {
      // Not a uuid: no such read, and the database is not asked (it would throw, and the screen would poll a 500).
      if (!z.uuid().safeParse(jobId).success) return apiError("Not found", 404);
      const status = await getProductPageStatus(jobId, clientId);
      return status ? apiOk(status) : apiError("Not found", 404);
    }),
  );
}
