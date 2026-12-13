import { listCanvasPictureNames } from "@/lib/db/media-cards";
import { apiOk, withCanvas, withTryCatch } from "@/lib/api/route-helpers";

// D620 — what this canvas's unnamed pictures are called: each card's kind and name, by picture URL.
// One request per open canvas, whatever its size; the names a multishot write adds come back in
// that write's own response, so nothing here is polled.
export async function GET(
  req: Request,
  { params }: { params: Promise<{ cid: string }> },
) {
  const { cid } = await params;
  return withCanvas(req, Promise.resolve({ id: cid }), { need: "view" }, async (canvasId) =>
    withTryCatch("Failed to load picture names", async () => apiOk({ names: await listCanvasPictureNames(canvasId) })),
  );
}
