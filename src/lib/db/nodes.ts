import "server-only";
import { createServerSupabase } from "@/lib/supabase/server";
import type { NodeWithActive } from "@/lib/canvas-nodes";
import type { TraceableBrandKB } from "@/lib/kb/schema";
import { getActiveKBVersion } from "./kb";
import { chunkIds, planReconcile } from "./reconcile";

// What the client sends us to persist (React Flow node, trimmed to DB columns).
export type PersistedNode = {
  id: string;
  type: string;
  position: { x: number; y: number };
  data: Record<string, unknown>;
};

// Resolve a node's client's active KB by walking node -> canvas -> client ->
// active_kb_version_id -> client_kb_versions.output.
// Returns null when the node (or its canvas) is missing (lets the route 404 +
// hint a retry during the autosave race). A node whose client has no active KB
// returns { kb: null } — not normally reachable, since the canvas-list page
// redirects to /kb unless kb_status === 'ready'.
export async function getNodeActiveKB(
  nodeId: string,
): Promise<
  { kb: TraceableBrandKB | null; kbVersionId: string | null; clientId: string } | null
> {
  const supabase = createServerSupabase();

  const { data: node, error: nodeErr } = await supabase
    .from("nodes")
    .select("canvas_id")
    .eq("id", nodeId)
    .maybeSingle();
  if (nodeErr) throw nodeErr;
  if (!node) return null;

  const { data: canvas, error: canvasErr } = await supabase
    .from("canvases")
    .select("client_id")
    .eq("id", (node as { canvas_id: string }).canvas_id)
    .maybeSingle();
  if (canvasErr) throw canvasErr;
  if (!canvas) return null; // dangling node (no canvas row) — treat as not found

  const clientId = (canvas as { client_id: string }).client_id;

  const versionRow = await getActiveKBVersion(clientId);
  if (!versionRow) return { kb: null, kbVersionId: null, clientId };
  return {
    kb: versionRow.output as unknown as TraceableBrandKB,
    kbVersionId: versionRow.id,
    clientId,
  };
}

// Read a node's own persisted data (jsonb). Used by the composer to take its seed from the
// Shot's OWN data.script (D28) rather than walking upstream (which would hit the dashed
// Script->Shot lineage edge and re-import the whole reel — breaking seed-and-fork, D21).
export async function getNodeData(
  nodeId: string,
): Promise<Record<string, unknown> | null> {
  const supabase = createServerSupabase();
  const { data, error } = await supabase
    .from("nodes")
    .select("data")
    .eq("id", nodeId)
    .maybeSingle();
  if (error) throw error;
  return (data as { data: Record<string, unknown> | null } | null)?.data ?? null;
}

/** A node's type, only if it is on this canvas (route ids are checked: rule 14). */
export async function getNodeTypeOnCanvas(nodeId: string, canvasId: string): Promise<string | null> {
  const supabase = createServerSupabase();
  const { data, error } = await supabase
    .from("nodes")
    .select("type")
    .eq("id", nodeId)
    .eq("canvas_id", canvasId)
    .maybeSingle();
  if (error) throw error;
  return (data as { type: string } | null)?.type ?? null;
}

export async function listNodes(canvasId: string): Promise<NodeWithActive[]> {
  const supabase = createServerSupabase();
  // Embed the active version's output via the nodes.active_version_id FK
  // (constraint name disambiguates it from node_versions.node_id).
  const { data, error } = await supabase
    .from("nodes")
    .select("*, active:node_versions!nodes_active_version_fk(output, approval_status)")
    .eq("canvas_id", canvasId);
  if (error) throw error;
  return (data ?? []) as unknown as NodeWithActive[];
}

// Reconcile the DB with the current canvas: upsert everything present, delete ONLY
// the nodes the client explicitly removed since load (passed as removedNodeIds).
// No longer deletes "everything not in my snapshot" — so a stale session can never
// delete a node another session added.
export async function saveCanvasNodes(
  canvasId: string,
  nodes: PersistedNode[],
  removedNodeIds: string[] = [],
): Promise<void> {
  const supabase = createServerSupabase();

  if (nodes.length > 0) {
    const rows = nodes.map((n) => ({
      id: n.id,
      canvas_id: canvasId,
      type: n.type,
      position: n.position,
      data: n.data,
    }));
    const { error } = await supabase.from("nodes").upsert(rows); // on conflict (id)
    if (error) throw error;
  }

  const { deleteIds } = planReconcile(
    nodes.map((n) => n.id),
    removedNodeIds,
  );
  // Chunked: one giant .in() list overflows the gateway's URL limit and the
  // delete silently fails (observed with a 900+ node mass-delete).
  for (const chunk of chunkIds(deleteIds)) {
    const { error: delErr } = await supabase
      .from("nodes")
      .delete()
      .eq("canvas_id", canvasId)
      .in("id", chunk);
    if (delErr) throw delErr;
  }
}

export type UpstreamOutput = {
  nodeId: string;
  type: string;
  data: Record<string, unknown>;
  activeOutput: unknown | null;
  versionId: string | null; // the source's active_version_id (recorded for D9)
};

// Load the active outputs of every node with an edge INTO `nodeId`. Follows each
// source node's active_version_id via the same FK embed as listNodes.
export async function getUpstreamOutputs(nodeId: string): Promise<UpstreamOutput[]> {
  const supabase = createServerSupabase();

  const { data: edges, error: edgeErr } = await supabase
    .from("edges")
    .select("source_node_id")
    .eq("target_node_id", nodeId);
  if (edgeErr) throw edgeErr;

  const sourceIds = (edges ?? []).map(
    (e) => (e as { source_node_id: string }).source_node_id,
  );
  if (sourceIds.length === 0) return [];

  const { data: nodes, error: nodeErr } = await supabase
    .from("nodes")
    .select("id, type, data, active_version_id, active:node_versions!nodes_active_version_fk(output)")
    .in("id", sourceIds);
  if (nodeErr) throw nodeErr;

  return (nodes ?? []).map((n) => {
    const row = n as unknown as {
      id: string;
      type: string;
      data: Record<string, unknown> | null;
      active_version_id: string | null;
      active: { output: unknown } | null;
    };
    return {
      nodeId: row.id,
      type: row.type,
      data: row.data ?? {},
      activeOutput: row.active?.output ?? null,
      versionId: row.active_version_id,
    };
  });
}

/**
 * D621 — what a canvas Script node holds for the shots fanned out of it: the script it came from
 * (when it was added from the Scripts page) and its parsed shots' labels and text. One query.
 */
export async function getScriptNodeShots(
  nodeId: string,
  /** The asking node's client: the id comes from node data the browser writes, so it is checked. */
  clientId: string,
): Promise<{ scriptId: string | null; shots: Array<{ label: string; text: string }> } | null> {
  const supabase = createServerSupabase();
  const { data, error } = await supabase
    .from("nodes")
    .select("script_id:data->assets->>scriptId, active:node_versions!nodes_active_version_fk(shots:output->visual_script->shots), canvases!inner(client_id)")
    .eq("id", nodeId)
    .eq("type", "script")
    .eq("canvases.client_id", clientId)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const row = data as unknown as { script_id: string | null; active: { shots: unknown } | { shots: unknown }[] | null };
  const active = Array.isArray(row.active) ? row.active[0] : row.active;
  const shots = (Array.isArray(active?.shots) ? active!.shots as unknown[] : []).map((s: any, i) => ({
    label: typeof s?.label === "string" && s.label.trim() ? s.label.trim() : `S${i + 1}`,
    text: typeof s?.description === "string" ? s.description : "",
  }));
  return { scriptId: typeof row.script_id === "string" ? row.script_id : null, shots };
}
