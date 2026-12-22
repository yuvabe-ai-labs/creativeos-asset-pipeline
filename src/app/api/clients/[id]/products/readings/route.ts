import * as z from "zod";
import { apiError, apiOk, withClient } from "@/lib/api/route-helpers";
import { PRODUCT_PICTURES_MAX } from "@/lib/products/constants";
import { COULD_NOT_START, startProductRead } from "@/lib/products/read/start";
import { isProductPictureUrl } from "@/lib/storage";

// POST /api/clients/:id/products/readings { pictures } → 202 { jobId }
// Starts Fill in details for a product's uploaded pictures. The reading is slow and paid, so it
// runs in the background; the page polls the job. Nothing is saved as a product here.

const Body = z.object({ pictures: z.array(z.string()).min(1).max(PRODUCT_PICTURES_MAX) });

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return withClient(req, params, { need: "generate" }, async (clientId, _client, caller, orgId) => {
    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success || !parsed.data.pictures.every((url) => isProductPictureUrl(url, clientId))) {
      return apiError("Add the pictures again.", 400);
    }
    try {
      return apiOk(await startProductRead({ clientId, orgId, userId: caller.userId, pictures: parsed.data.pictures }), 202);
    } catch (e) {
      console.error("[api] could not start a product reading", e);
      return apiError(COULD_NOT_START, 502);
    }
  });
}
