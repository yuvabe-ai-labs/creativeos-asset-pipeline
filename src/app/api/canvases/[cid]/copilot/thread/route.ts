import { apiOk, withCanvas, withTryCatch } from "@/lib/api/route-helpers";
import { canvasOpening } from "@/lib/canvas-copilot/opening";
import { listCanvasMessages } from "@/lib/db/canvas-copilot-messages";
import { getClientById } from "@/lib/db/clients";
import { getScript } from "@/lib/db/scripts";

type Ctx = { params: Promise<{ cid: string }> };

// GET /api/canvases/:cid/copilot/thread — the canvas's copilot thread (D573), for everyone who can
// open the canvas. One read when the thread has messages; an empty thread also reads the client's
// slug and the script's title for the opening line, which is shown, not stored, until the first turn.
export async function GET(req: Request, { params }: Ctx) {
  const { cid } = await params;
  return withCanvas(req, Promise.resolve({ id: cid }), { need: "view" }, async (canvasId, canvas) =>
    withTryCatch("Could not load the copilot's thread.", async () => {
      const messages = await listCanvasMessages(canvasId);
      if (messages.length > 0) return apiOk({ messages, opening: null });
      const [client, script] = await Promise.all([
        getClientById(canvas.client_id),
        canvas.source_script_id ? getScript(canvas.client_id, canvas.source_script_id) : Promise.resolve(null),
      ]);
      const opening = canvasOpening(script ? { id: script.id, title: script.doc.header.title } : null, client?.slug ?? "");
      return apiOk({ messages, opening });
    }),
  );
}
