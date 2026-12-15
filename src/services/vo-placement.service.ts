import type { VoPlacement } from "@/lib/nodes/multishot-story";
import { readJson } from "./read-json";

/** D640 — GET /api/nodes/:id/vo-placement: who a Multishot's script puts on screen, and its cast. */
class VoPlacementService {
  async get(nodeId: string): Promise<VoPlacement | null> {
    const res = await fetch(`/api/nodes/${nodeId}/vo-placement`);
    const json = await readJson<{ placement?: VoPlacement | null }>(res, "Could not read who is on screen.");
    return json.placement ?? null;
  }
}

export const voPlacementService = new VoPlacementService();
