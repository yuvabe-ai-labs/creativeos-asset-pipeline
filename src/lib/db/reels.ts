import "server-only";
import { resolveDisplayNames } from "@/lib/db/profiles";
import type { ClientProduct } from "@/lib/products/schema";
import { REEL_STUCK_MS } from "@/lib/reels/constants";
import { REEL_COLUMNS, REEL_ROW_COLUMNS, SHOT_COLUMNS, toReel, toReelRow } from "@/lib/reels/rows";
import type { Reel, ReelIdea, ReelRow, ReelStatus, ShotText, ShotTextKey, SketchStatus } from "@/lib/reels/schema";
import { createServerSupabase } from "@/lib/supabase/server";
import { CONCEPT_COLUMNS, toConcept } from "@/lib/templates/rows";
import type { TemplateConcept } from "@/lib/templates/schema";

// Reels made from a template (migration 0127). Read and written through the service role by the
// /api/clients/[id]/reels routes, which have already checked the caller may act on the brand, and
// by the board task. Every query is scoped by client_id except the task's own reads and the home
// list, which is scoped by the agency and the brands the caller may see. A removed reel is never read.

const REELS = "template_reels";
const SHOTS = "template_reel_shots";
/** The most reels a list shows. */
const LIST_MAX = 200;

type Row = Record<string, unknown>;

/** A reel can be taken or removed when nothing is writing or drawing it, or when that stopped long ago. */
const freeFilter = () => `status.in.(ready,failed),updated_at.lt.${new Date(Date.now() - REEL_STUCK_MS).toISOString()}`;

/** The switched-on concepts of a category, in order. One query. */
export async function listConceptsOfCategory(categoryId: string): Promise<TemplateConcept[]> {
  const { data, error } = await createServerSupabase().from("template_concepts").select(CONCEPT_COLUMNS)
    .eq("category_id", categoryId).eq("active", true).order("sort", { ascending: true });
  if (error) throw error;
  return ((data ?? []) as Row[]).map(toConcept);
}

/** One reel per idea, in the order given, each with its shots: the idea's words, the script still to write. */
export async function insertReels(args: {
  orgId: string; clientId: string; userId: string; batchId: string; product: ClientProduct; concept: TemplateConcept; ideas: ReelIdea[];
}): Promise<string[]> {
  const { orgId, clientId, userId, batchId, product, concept, ideas } = args;
  const supabase = createServerSupabase();
  const ids = ideas.map(() => crypto.randomUUID());
  const { error } = await supabase.from(REELS).insert(ideas.map((idea, i) => ({
    id: ids[i], org_id: orgId, client_id: clientId, batch_id: batchId, position: i, product_id: product.id, concept_id: concept.id,
    product_name: product.name, concept_name: concept.name, on_screen: concept.onScreen, sound: concept.sound, pictures: product.pictures,
    idea: { title: idea.title, angle: idea.angle, place: idea.place, story: idea.story }, status: "writing", created_by: userId,
  })));
  if (error) throw error;
  const shots = ideas.flatMap((idea, i) => idea.shots.map((shot, position) => ({
    org_id: orgId, reel_id: ids[i], position, details: { ...shot, seconds: 0, sound: "", line: "", speaker: "" } satisfies ShotText,
  })));
  const { error: shotsError } = await supabase.from(SHOTS).insert(shots);
  if (shotsError) {
    // Nothing has been drawn or charged yet: a reel with no shots is taken back out, not left behind.
    await supabase.from(REELS).delete().in("id", ids);
    throw shotsError;
  }
  return ids;
}

export async function countReelsInBatch(clientId: string, batchId: string): Promise<number> {
  const { count, error } = await createServerSupabase().from(REELS).select("id", { count: "exact", head: true })
    .eq("client_id", clientId).eq("batch_id", batchId).is("removed_at", null);
  if (error) throw error;
  return count ?? 0;
}

/** What each reel has really been charged: its succeeded generations. One query. */
export async function reelCredits(reelIds: string[]): Promise<Map<string, number>> {
  const sums = new Map<string, number>();
  if (reelIds.length === 0) return sums;
  const { data, error } = await createServerSupabase().from("generations").select("reel_id, credits_charged")
    .in("reel_id", reelIds).eq("status", "succeeded");
  if (error) throw error;
  for (const r of (data ?? []) as Array<{ reel_id: string; credits_charged: number | null }>) {
    if (r.credits_charged !== null) sums.set(r.reel_id, (sums.get(r.reel_id) ?? 0) + r.credits_charged);
  }
  return sums;
}

async function withShots(rows: Row[]): Promise<Reel[]> {
  if (rows.length === 0) return [];
  const ids = rows.map((r) => r.id as string);
  const supabase = createServerSupabase();
  const [shots, credits] = await Promise.all([
    supabase.from(SHOTS).select(SHOT_COLUMNS).in("reel_id", ids).then(({ data, error }) => {
      if (error) throw error;
      return (data ?? []) as Row[];
    }),
    reelCredits(ids),
  ]);
  const now = Date.now();
  return rows.map((r) => toReel(r, shots.filter((s) => s.reel_id === r.id), credits.get(r.id as string) ?? 0, now));
}

export async function getReel(clientId: string, reelId: string): Promise<Reel | null> {
  const { data, error } = await createServerSupabase().from(REELS).select(REEL_COLUMNS)
    .eq("client_id", clientId).eq("id", reelId).is("removed_at", null).maybeSingle();
  if (error) throw error;
  return data ? (await withShots([data as Row]))[0] : null;
}

/** The board task's read: by id alone, with what drawing needs. Null when the reel is gone. */
export async function getReelForRun(reelId: string): Promise<{ reel: Reel; orgId: string; pictures: string[]; createdBy: string | null } | null> {
  const { data, error } = await createServerSupabase().from(REELS).select(REEL_COLUMNS).eq("id", reelId).is("removed_at", null).maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const row = data as Row;
  const pictures = (Array.isArray(row.pictures) ? row.pictures : [])
    .flatMap((p) => (p && typeof p === "object" && typeof (p as Row).url === "string" ? [(p as Row).url as string] : []));
  const [reel] = await withShots([row]);
  return { reel, orgId: row.org_id as string, pictures, createdBy: (row.created_by as string | null) ?? null };
}

/** The reels started together, in the order they were ticked. Three queries whatever their number. */
export async function listBatch(clientId: string, batchId: string): Promise<Reel[]> {
  const { data, error } = await createServerSupabase().from(REELS).select(REEL_COLUMNS)
    .eq("client_id", clientId).eq("batch_id", batchId).is("removed_at", null)
    .order("created_at", { ascending: true }).order("position", { ascending: true });
  if (error) throw error;
  return withShots((data ?? []) as Row[]);
}

/** The Reels list, newest first. `clientIds` null means every brand of the agency; an empty list
 *  means none, and asks nothing. A fixed number of queries whatever the number of reels. */
export async function listReelRows(args: { clientIds: string[] | null; orgId: string; userId: string }): Promise<ReelRow[]> {
  const { clientIds, orgId, userId } = args;
  if (clientIds && clientIds.length === 0) return [];
  const supabase = createServerSupabase();
  let query = supabase.from(REELS).select(REEL_ROW_COLUMNS).eq("org_id", orgId).is("removed_at", null);
  if (clientIds) query = query.in("client_id", clientIds);
  const { data, error } = await query.order("created_at", { ascending: false }).limit(LIST_MAX);
  if (error) throw error;
  const rows = (data ?? []) as Row[];
  if (rows.length === 0) return [];
  const brandIds = [...new Set(rows.map((r) => r.client_id as string))];
  const [credits, brands, names] = await Promise.all([
    reelCredits(rows.map((r) => r.id as string)),
    supabase.from("clients").select("id, name, slug").in("id", brandIds).then(({ data: found, error: failed }) => {
      if (failed) throw failed;
      return new Map(((found ?? []) as Array<{ id: string; name: string; slug: string }>).map((c) => [c.id, c]));
    }),
    resolveDisplayNames(orgId, rows.flatMap((r) => (typeof r.created_by === "string" ? [r.created_by] : []))),
  ]);
  const now = Date.now();
  return rows.map((r) => {
    const brand = brands.get(r.client_id as string);
    const by = r.created_by as string | null;
    return toReelRow(r, {
      clientName: brand?.name ?? "", clientSlug: brand?.slug ?? "", startedBy: (by && names.get(by)) || "",
      mine: by === userId, credits: credits.get(r.id as string) ?? 0,
    }, now);
  });
}

export async function setReelStatus(reelId: string, status: ReelStatus, error: string | null = null): Promise<void> {
  const { error: failed } = await createServerSupabase().from(REELS)
    .update({ status, error, updated_at: new Date().toISOString() }).eq("id", reelId);
  if (failed) throw failed;
}

/** Takes a reel for writing or drawing in one write, so two presses never draw it twice. False
 *  when something is already writing or drawing it, or it is not this brand's. */
export async function claimReel(clientId: string, reelId: string, status: "writing" | "drawing"): Promise<boolean> {
  const { data, error } = await createServerSupabase().from(REELS)
    .update({ status, error: null, updated_at: new Date().toISOString() })
    .eq("client_id", clientId).eq("id", reelId).is("removed_at", null).or(freeFilter()).select("id");
  if (error) throw error;
  return (data ?? []).length > 0;
}

/** Settles a reel whose task died without saying so. Nothing changes once it is ready or failed. */
export async function failReelIfLive(reelId: string, error: string): Promise<void> {
  const { error: failed } = await createServerSupabase().from(REELS)
    .update({ status: "failed", error, updated_at: new Date().toISOString() }).eq("id", reelId).in("status", ["writing", "drawing"]);
  if (failed) throw failed;
}

export async function setReelRunId(reelId: string, runId: string): Promise<void> {
  const { error } = await createServerSupabase().from(REELS).update({ trigger_run_id: runId }).eq("id", reelId);
  if (error) throw error;
}

/** Writes each shot's words by its position. One write per shot, together. */
export async function saveScript(reelId: string, shots: ShotText[]): Promise<void> {
  const supabase = createServerSupabase();
  const results = await Promise.all(shots.map((details, position) =>
    supabase.from(SHOTS).update({ details }).eq("reel_id", reelId).eq("position", position)));
  const failed = results.find((r) => r.error);
  if (failed?.error) throw failed.error;
}

/** Changes one of a shot's words. Never touches its sketch. False when the reel or the shot is not this brand's. */
export async function saveShotText(clientId: string, reelId: string, shotId: string, key: ShotTextKey, value: string | number): Promise<boolean> {
  const supabase = createServerSupabase();
  const owner = await supabase.from(REELS).select("id").eq("client_id", clientId).eq("id", reelId).is("removed_at", null).maybeSingle();
  if (owner.error) throw owner.error;
  if (!owner.data) return false;
  const read = await supabase.from(SHOTS).select("details").eq("id", shotId).eq("reel_id", reelId).maybeSingle();
  if (read.error) throw read.error;
  if (!read.data) return false;
  const stored = (read.data as { details: Record<string, unknown> | null }).details ?? {};
  const { data, error } = await supabase.from(SHOTS).update({ details: { ...stored, [key]: value } }).eq("id", shotId).eq("reel_id", reelId).select("id");
  if (error) throw error;
  return (data ?? []).length > 0;
}

/** Writes a sketch's state. Never touches the shot's words. */
export async function setSketch(shotId: string, sketch: { status: SketchStatus; url?: string | null; error?: string | null; generationId?: string | null }): Promise<void> {
  const values: Row = { sketch_status: sketch.status, sketch_error: sketch.error ?? null };
  if (sketch.status === "drawing") values.sketch_started_at = new Date().toISOString();
  if (sketch.url !== undefined) values.sketch_url = sketch.url;
  if (sketch.generationId !== undefined) values.generation_id = sketch.generationId;
  const { error } = await createServerSupabase().from(SHOTS).update(values).eq("id", shotId);
  if (error) throw error;
}

/** Hides a reel for good. Refused ("busy") while it is being written or drawn; one write decides. */
export async function removeReel(clientId: string, reelId: string, userId: string): Promise<"removed" | "busy" | "missing"> {
  const supabase = createServerSupabase();
  const { data, error } = await supabase.from(REELS).update({ removed_at: new Date().toISOString(), removed_by: userId })
    .eq("client_id", clientId).eq("id", reelId).is("removed_at", null).or(freeFilter()).select("id");
  if (error) throw error;
  if ((data ?? []).length > 0) return "removed";
  const there = await supabase.from(REELS).select("id").eq("client_id", clientId).eq("id", reelId).is("removed_at", null).maybeSingle();
  if (there.error) throw there.error;
  return there.data ? "busy" : "missing";
}
