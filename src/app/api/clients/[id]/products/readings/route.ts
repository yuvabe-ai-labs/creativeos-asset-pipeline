import * as z from "zod";
import { apiError, apiOk, withClient } from "@/lib/api/route-helpers";
import { PAGE_AGAIN, PRODUCT_PICTURES_MAX } from "@/lib/products/constants";
import { getProductPageWords } from "@/lib/products/page/status";
import { COULD_NOT_START, startProductRead } from "@/lib/products/read/start";
import { isProductPictureUrl } from "@/lib/storage";

// POST /api/clients/:id/products/readings { pictures, pageJobId? } → 202 { jobId }
// Starts Fill in details for a product's pictures and, when Get pictures has read one, its page. The reading is slow and paid, so it
// runs in the background; the page polls the job. Nothing is saved as a product here.

const Body = z.object({ pictures: z.array(z.string()).min(1).max(PRODUCT_PICTURES_MAX), pageJobId: z.string().nullable().default(null) });

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return withClient(req, params, { need: "generate" }, async (clientId, _client, caller, orgId) => {
    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success || !parsed.data.pictures.every((url) => isProductPictureUrl(url, clientId))) {
      return apiError("Add the pictures again.", 400);
    }
    // The page must be one this client read, and finished (rule 14): otherwise nothing is started.
    const { pictures, pageJobId } = parsed.data;
    if (pageJobId !== null && (!z.uuid().safeParse(pageJobId).success || (await getProductPageWords(pageJobId, clientId)) === null)) {
      return apiError(PAGE_AGAIN, 400);
    }
    try {
      return apiOk(await startProductRead({ clientId, orgId, userId: caller.userId, pictures, pageJobId }), 202);
    } catch (e) {
      console.error("[api] could not start a product reading", e);
      return apiError(COULD_NOT_START, 502);
    }
  });
}
