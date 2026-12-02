import { randomUUID } from "node:crypto";
import { z } from "zod";
import { apiError, apiOk, withCanvas, withTryCatch } from "@/lib/api/route-helpers";
import { CANVAS_IMAGE_EXTENSIONS } from "@/lib/canvas-copilot/constants";
import { lockRefusal } from "@/lib/canvas-copilot/lock";
import { getCanvasLockHolder } from "@/lib/db/canvas-lock";
import { FILE_NODE_IMAGE_SIZE_LIMIT } from "@/lib/nodes/file-constants";
import { signCanvasCopilotImage } from "@/lib/storage";
import { extForContentType } from "@/lib/storage/paths";

type Ctx = { params: Promise<{ cid: string }> };

const bodySchema = z.object({
  sessionId: z.string().min(1).max(200),
  filename: z.string().min(1).max(300),
  contentType: z.string().max(100).optional(),
  size: z.number().nonnegative(),
});

const NOT_A_PICTURE = "PNG, JPG or WebP up to 10 MB";

// POST /api/canvases/:cid/copilot/attachments/sign — a picture attached in the canvas chat goes
// straight from the browser to GCS under this canvas's copilot folder (D605).
export async function POST(req: Request, { params }: Ctx) {
  const { cid } = await params;
  return withCanvas(req, Promise.resolve({ id: cid }), { need: "generate" }, async (canvasId, canvas) =>
    withTryCatch("Could not authorize the upload.", async () => {
      const body = bodySchema.safeParse(await req.json().catch(() => null));
      if (!body.success) return apiError(NOT_A_PICTURE, 400);
      const refused = lockRefusal(await getCanvasLockHolder(canvasId), body.data.sessionId);
      if (refused) return refused;

      const ext = body.data.filename.split(".").pop()?.toLowerCase() ?? "";
      if (!CANVAS_IMAGE_EXTENSIONS.has(ext) || body.data.size > FILE_NODE_IMAGE_SIZE_LIMIT) {
        return apiError(NOT_A_PICTURE, 400);
      }

      // The object is public, so the type it is stored under must be the picture's own: a .png
      // sent as text/html would otherwise be served as a page (R17).
      const canonicalExt = ext === "jpeg" ? "jpg" : ext;
      if (extForContentType(body.data.contentType ?? "") !== canonicalExt) return apiError(NOT_A_PICTURE, 400);

      const id = randomUUID();
      const { signedUrl, path, url } = await signCanvasCopilotImage({
        clientId: canvas.client_id,
        canvasId,
        id,
        ext,
        contentType: body.data.contentType ?? "",
      });
      return apiOk({ signedUrl, path, url, id });
    }),
  );
}
