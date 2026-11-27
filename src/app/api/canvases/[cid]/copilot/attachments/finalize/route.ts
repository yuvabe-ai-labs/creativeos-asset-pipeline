import { z } from "zod";
import { apiError, apiOk, withCanvas, withTryCatch } from "@/lib/api/route-helpers";
import { CANVAS_IMAGE_EXTENSIONS } from "@/lib/canvas-copilot/constants";
import { lockRefusal } from "@/lib/canvas-copilot/lock";
import { getCanvasLockHolder } from "@/lib/db/canvas-lock";
import type { Attachment } from "@/lib/journey/thread/attachment";
import { publicUrlFor } from "@/lib/storage/gcs";
import { canvasCopilotPrefix } from "@/lib/storage/paths";

type Ctx = { params: Promise<{ cid: string }> };

// uploadViaSignedUrl posts { path, filename, size, ...finalizeBody } and never sees the id the
// sign route returned, so the id may be absent (read from the path) and the name may arrive as
// `filename`.
const bodySchema = z.object({
  sessionId: z.string().min(1).max(200),
  id: z.string().uuid().optional(),
  path: z.string().min(1).max(500),
  name: z.string().min(1).max(300).optional(),
  filename: z.string().min(1).max(300).optional(),
});

// POST /api/canvases/:cid/copilot/attachments/finalize — the picture is in GCS; hand back the
// Attachment the next turn carries. The path must be one this canvas's sign route could have made.
export async function POST(req: Request, { params }: Ctx) {
  const { cid } = await params;
  return withCanvas(req, Promise.resolve({ id: cid }), { need: "generate" }, async (canvasId, canvas) =>
    withTryCatch("Could not save the picture.", async () => {
      const body = bodySchema.safeParse(await req.json().catch(() => null));
      if (!body.success) return apiError("That is not an uploaded picture.", 400);
      const refused = lockRefusal(await getCanvasLockHolder(canvasId), body.data.sessionId);
      if (refused) return refused;

      const { path } = body.data;
      const prefix = canvasCopilotPrefix(canvas.client_id, canvasId);
      const file = path.startsWith(prefix) ? path.slice(prefix.length) : "";
      const dot = file.lastIndexOf(".");
      const stem = dot > 0 ? file.slice(0, dot) : "";
      const ext = dot > 0 ? file.slice(dot + 1).toLowerCase() : "";
      const id = body.data.id ?? stem;
      if (!file || file.includes("/") || !z.string().uuid().safeParse(id).success || stem !== id || !CANVAS_IMAGE_EXTENSIONS.has(ext)) {
        return apiError("Upload path does not belong to this canvas.", 400);
      }

      const attachment: Attachment = {
        kind: "image",
        id,
        name: body.data.name ?? body.data.filename ?? "picture",
        url: publicUrlFor(path),
      };
      return apiOk(attachment);
    }),
  );
}
