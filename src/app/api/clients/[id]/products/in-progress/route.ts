import { apiError, apiOk, withClient } from "@/lib/api/route-helpers";
import { listProductsInProgress } from "@/lib/db/products-progress";
import { PRODUCTS_IN_PROGRESS_FAILED } from "@/lib/products/progress";

type Ctx = { params: Promise<{ id: string }> };

// GET /api/clients/:id/products/in-progress → { products }
// The brand's products that are being added: a page or its details being read, or read and not saved yet.

export async function GET(req: Request, { params }: Ctx) {
  return withClient(req, params, { need: "view" }, async (clientId, _client, _caller, orgId) => {
    try {
      return apiOk({ products: await listProductsInProgress({ clientIds: [clientId], orgId }) });
    } catch (e) {
      // The raw reason is for the log; the person reads one plain line.
      console.error("[products-in-progress]", e instanceof Error ? e.message : e);
      return apiError(PRODUCTS_IN_PROGRESS_FAILED, 500);
    }
  });
}
