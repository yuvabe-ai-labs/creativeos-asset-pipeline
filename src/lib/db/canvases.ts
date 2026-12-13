import "server-only";
import { createServerSupabase } from "@/lib/supabase/server";
import { uniqueSlug } from "@/lib/slug";
import type { CanvasRow } from "./types";
import {
  mapRecentCanvas,
  type RawRecentCanvasRow,
  type RecentCanvas,
} from "./recent-canvas";

// The canvases repository — same shape as clients, scoped to a client.

export async function listCanvases(clientId: string): Promise<CanvasRow[]> {
  const supabase = createServerSupabase();
  const { data, error } = await supabase
    .from("canvases")
    .select("*")
    .eq("client_id", clientId)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data ?? []) as CanvasRow[];
}

export async function getCanvasById(id: string): Promise<CanvasRow | null> {
  const supabase = createServerSupabase();
  const { data, error } = await supabase
    .from("canvases")
    .select("*")
    .eq("id", id)
    .maybeSingle();
  if (error) throw error;
  return (data as CanvasRow) ?? null;
}

export async function getCanvasBySlug(
  clientId: string,
  slug: string,
): Promise<CanvasRow | null> {
  const supabase = createServerSupabase();
  const { data, error } = await supabase
    .from("canvases")
    .select("*")
    .eq("client_id", clientId)
    .eq("slug", slug)
    .maybeSingle();
  if (error) throw error;
  return (data as CanvasRow) ?? null;
}

export async function createCanvas(input: {
  clientId: string;
  orgId: string;
  name: string;
  /** D372 — set when the canvas is created from an approved script. */
  sourceScriptId?: string | null;
}): Promise<CanvasRow> {
  const supabase = createServerSupabase();
  const { data: existing, error: readErr } = await supabase
    .from("canvases")
    .select("slug")
    .eq("client_id", input.clientId);
  if (readErr) throw readErr;
  const slug = uniqueSlug(
    input.name,
    (existing ?? []).map((r: { slug: string }) => r.slug),
  );

  const { data, error } = await supabase
    .from("canvases")
    .insert({ client_id: input.clientId, org_id: input.orgId, slug, name: input.name, source_script_id: input.sourceScriptId ?? null })
    .select()
    .single();
  if (error) throw error;
  return data as CanvasRow;
}

/** D372 — the canvas an approved script started, if it still exists (deleting a canvas frees it). */
export async function getScriptCanvas(clientId: string, scriptId: string): Promise<CanvasRow | null> {
  const supabase = createServerSupabase();
  const { data, error } = await supabase
    .from("canvases")
    .select("*")
    .eq("client_id", clientId)
    .eq("source_script_id", scriptId)
    .maybeSingle();
  if (error) throw error;
  return (data as CanvasRow) ?? null;
}

// Recency-sorted canvases within the caller's org (for the Clients-home "Recent
// canvases" tab). Capped so the list stays bounded as canvas count grows. Org-scoped
// for everyone, including super_admin — see the note on listClients. clientIds: the person's
// picked clients, or null when they are on all clients.
export async function listRecentCanvases(
  orgId: string,
  clientIds: readonly string[] | null,
  limit = 30,
): Promise<RecentCanvas[]> {
  const supabase = createServerSupabase();
  let query = supabase
    .from("canvases")
    .select("*, clients!inner(slug, name, logo_url, org_id)")
    .eq("clients.org_id", orgId);
  if (clientIds !== null) query = query.in("client_id", [...clientIds]);
  const { data, error } = await query.order("updated_at", { ascending: false }).limit(limit);
  if (error) throw error;
  return ((data ?? []) as RawRecentCanvasRow[]).map(mapRecentCanvas);
}

// The concurrency token for autosave: the canvas's updated_at (bumped by the
// child-table triggers in migration 0008 on every node/edge/version write).
export async function getCanvasUpdatedAt(
  canvasId: string,
): Promise<string | null> {
  const supabase = createServerSupabase();
  const { data, error } = await supabase
    .from("canvases")
    .select("updated_at")
    .eq("id", canvasId)
    .maybeSingle();
  if (error) throw error;
  return (data as { updated_at: string } | null)?.updated_at ?? null;
}

export async function renameCanvas(
  id: string,
  name: string,
): Promise<CanvasRow> {
  const supabase = createServerSupabase();
  const { data, error } = await supabase
    .from("canvases")
    .update({ name })
    .eq("id", id)
    .select()
    .maybeSingle();
  if (error) throw error;
  if (!data) throw new Error("Canvas not found");
  return data as CanvasRow;
}

export async function deleteCanvas(id: string): Promise<void> {
  const supabase = createServerSupabase();
  // Guard: refuse to delete if a session is actively editing (fresh heartbeat within 60s)
  const { data: canvas } = await supabase
    .from("canvases")
    .select("editing_session_id, editing_heartbeat_at")
    .eq("id", id)
    .maybeSingle();
  if (canvas?.editing_session_id && canvas.editing_heartbeat_at) {
    const heartbeat = new Date(canvas.editing_heartbeat_at).getTime();
    if (Date.now() - heartbeat < 60_000) {
      throw new Error("Canvas is currently being edited — close all editor tabs first.");
    }
  }
  const { error } = await supabase.from("canvases").delete().eq("id", id);
  if (error) throw error;
}

export type ClientCanvasActivity = { clientId: string; canvases: number; lastAt: string | null };

/** Every client's canvas count and when one was last worked on, for Admin's agency Clients tab.
 *  One read of two columns for the whole agency (indexed on org_id), counted here. */
export async function listCanvasActivityByClient(orgId: string): Promise<ClientCanvasActivity[]> {
  const { data, error } = await createServerSupabase().from("canvases").select("client_id, updated_at").eq("org_id", orgId);
  if (error) throw error;
  const byClient = new Map<string, ClientCanvasActivity>();
  for (const row of (data ?? []) as { client_id: string; updated_at: string | null }[]) {
    const c = byClient.get(row.client_id) ?? { clientId: row.client_id, canvases: 0, lastAt: null };
    c.canvases += 1;
    if (row.updated_at && (!c.lastAt || row.updated_at > c.lastAt)) c.lastAt = row.updated_at;
    byClient.set(row.client_id, c);
  }
  return [...byClient.values()];
}
