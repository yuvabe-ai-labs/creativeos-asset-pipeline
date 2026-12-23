import type { ScriptPeopleMap } from "@/lib/scripts/script-people-map";
import { readJson } from "./read-json";

class ScriptPeopleService {
  /** GET /api/canvases/:cid/script-people — by Script node id. */
  async list(canvasId: string): Promise<Record<string, ScriptPeopleMap>> {
    const res = await fetch(`/api/canvases/${canvasId}/script-people`);
    const json = await readJson<{ people?: Record<string, ScriptPeopleMap> }>(res, "Could not load who is in the shots.");
    return json.people ?? {};
  }
}

export const scriptPeopleService = new ScriptPeopleService();
