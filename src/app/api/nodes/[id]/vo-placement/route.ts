import { apiError, apiOk, withNode, withTryCatch } from "@/lib/api/route-helpers";
import { loadMultishotStory } from "@/lib/nodes/resolve-inputs";
import { voPlacement } from "@/lib/nodes/multishot-story";
import type { MultishotCut } from "@/lib/nodes/multishot-cuts";
import type { ReelScript } from "@/lib/nodes/reel-script";

type Ctx = { params: Promise<{ id: string }> };

// GET /api/nodes/:id/vo-placement — D640: for a Multishot node, who its script puts on screen across
// its shots and the script's cast, so the speaker list can show a line as on camera or off-screen
// the way the video request will send it. `placement` is null when the script does not say.
export async function GET(req: Request, { params }: Ctx) {
  return withNode(req, params, { need: "view" }, async (_nodeId, node, _caller, clientId) =>
    withTryCatch("Could not read who is on screen.", async () => {
      if (node.type !== "multishot") return apiError("Not a Multishot node.", 400);
      const data = (node.data ?? {}) as Record<string, unknown>;
      const cuts = ((data.cuts as MultishotCut[] | undefined) ?? []).filter((c) => c && typeof c.id === "string");
      const cutIds = cuts.map((c) => c.id);
      const story = await loadMultishotStory(data, cutIds, data.script as ReelScript | undefined, clientId);
      return apiOk({ placement: voPlacement(story, cutIds) });
    }),
  );
}
