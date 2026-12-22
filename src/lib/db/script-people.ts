import "server-only";
import { createServerSupabase } from "@/lib/supabase/server";
import { scriptPeopleMap, type ScriptPeopleMap } from "@/lib/scripts/script-people-map";

type Row = { id: string; script_id: string | null; active: { shots: unknown } | { shots: unknown }[] | null };

function labelsOf(row: Row): string[] {
  const active = Array.isArray(row.active) ? row.active[0] : row.active;
  const shots = Array.isArray(active?.shots) ? (active!.shots as unknown[]) : [];
  return shots.map((s, i) => {
    const label = (s as { label?: unknown } | null)?.label;
    return typeof label === "string" && label.trim() ? label.trim() : `S${i + 1}`;
  });
}

// Two queries per call, whatever the canvas size: the Script nodes with their active version's shot
// labels (the select shape of getScriptNodeShots), then their saved scripts' cast and shots.
async function load(clientId: string, filter: { canvasId: string } | { scriptNodeId: string }): Promise<Record<string, ScriptPeopleMap>> {
  const supabase = createServerSupabase();
  let q = supabase
    .from("nodes")
    .select("id, script_id:data->assets->>scriptId, active:node_versions!nodes_active_version_fk(shots:output->visual_script->shots), canvases!inner(client_id)")
    .eq("type", "script")
    .eq("canvases.client_id", clientId);
  q = "canvasId" in filter ? q.eq("canvas_id", filter.canvasId) : q.eq("id", filter.scriptNodeId);
  const { data: nodes, error } = await q;
  if (error) throw error;
  const rows = (nodes ?? []) as unknown as Row[];
  const scriptIds = [...new Set(rows.map((r) => r.script_id).filter((x): x is string => typeof x === "string" && !!x))];
  if (scriptIds.length === 0) return {};
  // Only the cast and the shots: never the whole doc.
  const { data: scripts, error: sErr } = await supabase
    .from("client_scripts")
    .select("id, cast:doc->cast, shots:doc->shots")
    .in("id", scriptIds)
    .eq("client_id", clientId);
  if (sErr) throw sErr;
  const docOf = new Map(((scripts ?? []) as Array<{ id: string; cast: unknown; shots: unknown }>).map((s) => [s.id, s]));
  const out: Record<string, ScriptPeopleMap> = {};
  for (const r of rows) {
    const map = scriptPeopleMap(labelsOf(r), r.script_id ? docOf.get(r.script_id) ?? null : null);
    if (map) out[r.id] = map;
  }
  return out;
}

/** D686 — every Script node on the canvas that came from a saved script: its cast and who is on screen. */
export function listScriptPeopleForCanvas(canvasId: string, clientId: string): Promise<Record<string, ScriptPeopleMap>> {
  return load(clientId, { canvasId });
}

/** D686 — the same for one Script node, for a request. Null when it did not come from a saved script. */
export async function getScriptNodePeople(scriptNodeId: string, clientId: string): Promise<ScriptPeopleMap | null> {
  return (await load(clientId, { scriptNodeId }))[scriptNodeId] ?? null;
}
