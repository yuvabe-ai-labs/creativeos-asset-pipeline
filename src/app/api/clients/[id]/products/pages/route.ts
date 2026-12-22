import { apiError, apiOk, withClient } from "@/lib/api/route-helpers";
import { LINK_PROBLEM, cleanProductLink } from "@/lib/products/page/link";
import { PAGE_COULD_NOT_START, startProductPageRead } from "@/lib/products/page/start";

// POST /api/clients/:id/products/pages { url } → 202 { jobId }
// Starts Get pictures for a product's page (D685). Opening the page is slow and paid, so it runs
// in the background; the screen polls the job. Nothing is saved as a product here.

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return withClient(req, params, { need: "generate" }, async (clientId, _client, caller, orgId) => {
    const body = (await req.json().catch(() => null)) as { url?: unknown } | null;
    const url = typeof body?.url === "string" ? cleanProductLink(body.url) : null;
    if (!url) return apiError(LINK_PROBLEM, 400);
    try {
      return apiOk(await startProductPageRead({ clientId, orgId, userId: caller.userId, url }), 202);
    } catch (e) {
      console.error("[api] could not start a product page read", e);
      return apiError(PAGE_COULD_NOT_START, 502);
    }
  });
}
