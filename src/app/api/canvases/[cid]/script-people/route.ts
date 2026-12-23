import { listScriptPeopleForCanvas } from "@/lib/db/script-people";
import { apiOk, withCanvas, withTryCatch } from "@/lib/api/route-helpers";

// D687 — who each script on this canvas puts in each shot, and its cast's avatars. One request per
// open canvas, whatever its size; refreshed only when a script lands or a cast member is linked.
export async function GET(req: Request, { params }: { params: Promise<{ cid: string }> }) {
  const { cid } = await params;
  return withCanvas(req, Promise.resolve({ id: cid }), { need: "view" }, async (canvasId, canvas) =>
    withTryCatch("Failed to load the script's people", async () =>
      apiOk({ people: await listScriptPeopleForCanvas(canvasId, canvas.client_id) })),
  );
}
