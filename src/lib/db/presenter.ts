import "server-only";
import { createServerSupabase } from "@/lib/supabase/server";

// D299 — the database reads behind "the presenter of a shot".

/** A node's client and its own data — the client to read the avatar under, and the prompt
 *  node's stored presenter switch. Null for a missing or dangling node. */
export async function getNodeClientAndData(
  nodeId: string,
): Promise<{ clientId: string; data: Record<string, unknown> } | null> {
  const supabase = createServerSupabase();
  const { data: node, error: nodeErr } = await supabase
    .from("nodes")
    .select("canvas_id, data")
    .eq("id", nodeId)
    .maybeSingle();
  if (nodeErr) throw nodeErr;
  if (!node) return null;
  const row = node as { canvas_id: string; data: Record<string, unknown> | null };

  const { data: canvas, error: canvasErr } = await supabase
    .from("canvases")
    .select("client_id")
    .eq("id", row.canvas_id)
    .maybeSingle();
  if (canvasErr) throw canvasErr;
  if (!canvas) return null;
  return { clientId: (canvas as { client_id: string }).client_id, data: row.data ?? {} };
}

/** D687 — every avatar connected to the Script node, newest edge first. Which one is whom is the
 *  cast's call (`resolveShotPeople`); a script with no saved cast still uses only the first. */
export async function getScriptAvatarSources(
  scriptNodeId: string,
): Promise<Array<{ avatarNodeId: string; avatarId: string }>> {
  const supabase = createServerSupabase();
  const { data: edges, error: edgeErr } = await supabase
    .from("edges")
    .select("source_node_id")
    .eq("target_node_id", scriptNodeId)
    .order("created_at", { ascending: false });
  if (edgeErr) throw edgeErr;
  const sourceIds = ((edges ?? []) as { source_node_id: string }[]).map((e) => e.source_node_id);
  if (sourceIds.length === 0) return [];

  const { data: nodes, error: nodeErr } = await supabase
    .from("nodes")
    .select("id, data")
    .in("id", sourceIds)
    .eq("type", "avatar");
  if (nodeErr) throw nodeErr;
  const byId = new Map(((nodes ?? []) as { id: string; data: Record<string, unknown> | null }[]).map((n) => [n.id, n]));

  return [...new Set(sourceIds)].flatMap((id) => {
    const avatarId = byId.get(id)?.data?.avatarId;
    return typeof avatarId === "string" && avatarId ? [{ avatarNodeId: id, avatarId }] : [];
  });
}
