import { apiError, apiOk, withClient } from "@/lib/api/route-helpers";
import { isUuid } from "@/lib/client-review/validate";
import { LINK_PROBLEM, cleanProductLink } from "@/lib/products/page/link";
import { PAGE_COULD_NOT_START, startProductPageRead } from "@/lib/products/page/start";

// POST /api/clients/:id/products/pages { url, replaces?, productId? } → 202 { jobId }
// Starts Get pictures for a product's page (D685). Opening the page is slow and paid, so it runs
// in the background; the screen polls the job. Nothing is saved as a product here.
// `replaces` (the read on the screen until now) and `productId` (the saved product whose screen
// this is) are only kept on the job, for the Reels list: they hide a row and open nothing, and the
// list honours them inside this brand alone.

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return withClient(req, params, { need: "generate" }, async (clientId, _client, caller, orgId) => {
    const body = (await req.json().catch(() => null)) as { url?: unknown; replaces?: unknown; productId?: unknown } | null;
    const url = typeof body?.url === "string" ? cleanProductLink(body.url) : null;
    if (!url) return apiError(LINK_PROBLEM, 400);
    const id = (v: unknown) => (typeof v === "string" && isUuid(v) ? v : null);
    const [replaces, productId] = [id(body?.replaces), id(body?.productId)];
    try {
      return apiOk(await startProductPageRead({ clientId, orgId, userId: caller.userId, url, ...(replaces ? { replaces } : {}), ...(productId ? { productId } : {}) }), 202);
    } catch (e) {
      console.error("[api] could not start a product page read", e);
      return apiError(PAGE_COULD_NOT_START, 502);
    }
  });
}
