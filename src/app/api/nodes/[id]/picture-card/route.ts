import { apiError, apiOk, withNode, withTryCatch } from "@/lib/api/route-helpers";
import { publicUrlFor } from "@/lib/storage/gcs";
import { ensureCards } from "@/lib/pictures/ensure-cards";

// POST /api/nodes/:id/picture-card — D620: name a picture just uploaded to this node. Writes its
// card (or reads the one already kept), records the call's cost, and answers with the name, so the
// canvas shows it at once. Only this node's own upload can be named here: the URL must be under the
// node's upload folder, the same check the upload's finalize makes.
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return withNode(req, params, { need: "edit" }, async (nodeId, node, caller, clientId, orgId) => {
    const body = (await req.json().catch(() => null)) as { url?: unknown; filename?: unknown } | null;
    const url = typeof body?.url === "string" ? body.url : "";
    const filename = typeof body?.filename === "string" ? body.filename.slice(0, 200) : undefined;
    if (!url.startsWith(publicUrlFor(`clients/${clientId}/canvases/${node.canvas_id}/nodes/${nodeId}/files/`))) {
      return apiError("That picture does not belong to this node.", 400);
    }
    return withTryCatch("Failed to name the picture", async () => {
      const cards = await ensureCards([{ url, ctx: filename ? { filename } : {} }], {
        orgId, clientId, userId: caller.userId, userEmail: caller.email, nodeId,
      });
      const card = cards.get(url);
      return apiOk({ names: card ? { [url]: { kind: card.kind, name: card.name } } : {} });
    });
  });
}
