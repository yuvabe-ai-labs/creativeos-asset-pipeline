import { apiError, apiOk, withAccess } from "@/lib/api/route-helpers";
import { listProductsInProgress } from "@/lib/db/products-progress";
import { clientIdsWith } from "@/lib/permissions/check";
import { accessOf } from "@/lib/permissions/server";
import { PRODUCTS_IN_PROGRESS_FAILED } from "@/lib/products/progress";

// GET /api/products/in-progress → { products }
// The products being added, across brands, for the home page's Reels list: only the brands the caller is on.

export async function GET(req: Request) {
  return withAccess(req, { need: "view" }, async (caller, orgId) => {
    try {
      return apiOk({ products: await listProductsInProgress({ clientIds: clientIdsWith(accessOf(caller), orgId, "view"), orgId }) });
    } catch (e) {
      // The raw reason is for the log; the person reads one plain line.
      console.error("[products-in-progress]", e instanceof Error ? e.message : e);
      return apiError(PRODUCTS_IN_PROGRESS_FAILED, 500);
    }
  });
}
