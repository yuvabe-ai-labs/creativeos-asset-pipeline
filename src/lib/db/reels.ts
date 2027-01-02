import "server-only";
import { latestReelVideoRuns, reelPersons } from "@/lib/db/generations";
import { resolveDisplayNames } from "@/lib/db/profiles";
import { listReelFinishes } from "@/lib/db/reel-finishes";
import type { ReelFinishListRow } from "@/lib/db/types";
import { conceptClipUrls } from "@/lib/db/templates";
import { listReelVersions } from "@/lib/db/versions";
import { clipStateOf, toReelClips } from "@/lib/reels/clip/rows";
import { finishStatusNow, readEndMade, readEndWords, readFinishSettings } from "@/lib/reels/finish/rows";
import { whereToBuy } from "@/lib/reels/finish/where";
import { toDetails } from "@/lib/products/rows";
import type { ClientProduct } from "@/lib/products/schema";
import { REEL_STUCK_MS } from "@/lib/reels/constants";
import { endWaits, isReelLive, reelStatusNow, sameFinishSettings } from "@/lib/reels/rules";
import { REEL_COLUMNS, REEL_ROW_COLUMNS, SHOT_COLUMNS, toReel, toReelRow } from "@/lib/reels/rows";
import type { EndWords, FinishSettings, Reel, ReelIdea, ReelRow, ReelStatus, ShotText, ShotTextKey, SketchStatus } from "@/lib/reels/schema";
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

/** One reel per idea, in the order given, each with its shots: the idea's words, the script still
 *  to write. Each comes back with the token its first run must show (takeReel). */
export async function insertReels(args: {
  orgId: string; clientId: string; userId: string; batchId: string; product: ClientProduct; concept: TemplateConcept; ideas: ReelIdea[];
}): Promise<Array<{ id: string; token: string }>> {
  const { orgId, clientId, userId, batchId, product, concept, ideas } = args;
  const supabase = createServerSupabase();
  const ids = ideas.map(() => crypto.randomUUID());
  const tokens = ideas.map(() => crypto.randomUUID());
  const { error } = await supabase.from(REELS).insert(ideas.map((idea, i) => ({
    id: ids[i], org_id: orgId, client_id: clientId, batch_id: batchId, position: i, product_id: product.id, concept_id: concept.id,
    product_name: product.name, concept_name: concept.name, on_screen: concept.onScreen, sound: concept.sound, pictures: product.pictures,
    idea: { id: idea.id, title: idea.title, angle: idea.angle, place: idea.place, story: idea.story, premise: idea.premise }, status: "writing", created_by: userId,
    run_token: tokens[i],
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
  return ids.map((id, i) => ({ id, token: tokens[i] }));
}

export async function countReelsInBatch(clientId: string, batchId: string): Promise<number> {
  const { count, error } = await createServerSupabase().from(REELS).select("id", { count: "exact", head: true })
    .eq("client_id", clientId).eq("batch_id", batchId).is("removed_at", null);
  if (error) throw error;
  return count ?? 0;
}

/** How many reels, not removed, were already made from these ideas: a second press of Next must
 *  not make, and charge for, the same reels again. An idea's id is its own, whatever job wrote it. */
export async function countReelsOfIdeas(clientId: string, ideaIds: string[]): Promise<number> {
  if (ideaIds.length === 0) return 0;
  const { count, error } = await createServerSupabase().from(REELS).select("id", { count: "exact", head: true })
    .eq("client_id", clientId).in("idea->>id", ideaIds).is("removed_at", null);
  if (error) throw error;
  return count ?? 0;
}

/** What each reel has really been charged: its succeeded generations, summed in the database
 *  (template_reel_credits, 0127), so the answer is one row per reel however many sketches were
 *  drawn. A failed read throws: it is never shown as nothing spent. */
export async function reelCredits(reelIds: string[]): Promise<Map<string, number>> {
  const sums = new Map<string, number>();
  if (reelIds.length === 0) return sums;
  const { data, error } = await createServerSupabase().rpc("template_reel_credits", { p_reel_ids: reelIds });
  if (error) throw error;
  for (const r of (data ?? []) as Array<{ reel_id: string; credits: number | string | null }>) sums.set(r.reel_id, Number(r.credits ?? 0));
  return sums;
}

/** Postgres and PostgREST: the table is not there (migration 0130 not applied yet). */
const NO_TABLE = new Set(["42P01", "PGRST205"]);

/** These reels' finishes (D730), in one query. Before the table exists it answers "none", and the
 *  board and the list show every reel as they did before finishing existed. Any other failed read
 *  fails the whole read: "none" would hide a finish that is running and stop the page looking again
 *  (performance rule 13), while a failed read leaves the page with what it last had. */
async function finishesOrNone(reelIds: string[]): Promise<ReelFinishListRow[]> {
  try {
    return await listReelFinishes(reelIds);
  } catch (e) {
    if (!NO_TABLE.has(String((e as { code?: unknown } | null)?.code))) throw e;
    console.error("[reel-finish] the finishes table is not there yet; the reels are shown without them", { reels: reelIds.length, error: e instanceof Error ? e.message : e });
    return [];
  }
}

/** The brands of these reels as the end card needs them (D740), in one query. A failed read throws: it is
 *  never taken for a brand with no logo (performance rule 13). */
async function brandsOf(rows: Row[]): Promise<Map<string, Reel["brand"]>> {
  const ids = [...new Set(rows.map((r) => r.client_id as string))];
  const { data, error } = await createServerSupabase().from("clients").select("id, name, logo_url").in("id", ids);
  if (error) throw error;
  return new Map(((data ?? []) as Array<{ id: string; name: string; logo_url: string | null }>).map((c) => [c.id, { name: c.name, hasLogo: Boolean(c.logo_url) }]));
}

async function withShots(rows: Row[]): Promise<Reel[]> {
  if (rows.length === 0) return [];
  const ids = rows.map((r) => r.id as string);
  const supabase = createServerSupabase();
  const conceptIds = [...new Set(rows.map((r) => r.concept_id).filter((id): id is string => typeof id === "string"))];
  const [shots, credits, versions, runs, persons, conceptClips, finishes, brands] = await Promise.all([
    supabase.from(SHOTS).select(SHOT_COLUMNS).in("reel_id", ids).then(({ data, error }) => {
      if (error) throw error;
      return (data ?? []) as Row[];
    }),
    reelCredits(ids),
    listReelVersions(ids),
    latestReelVideoRuns(ids),
    reelPersons(ids),
    conceptClipUrls(conceptIds),
    finishesOrNone(ids),
    brandsOf(rows),
  ]);
  const now = Date.now();
  const finishOf = new Map(finishes.map((f) => [f.version_id, f]));
  return rows.map((r) => toReel(r, shots.filter((s) => s.reel_id === r.id), credits.get(r.id as string) ?? 0, now,
    toReelClips(versions.filter((v) => v.reel_id === r.id), runs.get(r.id as string) ?? null, now, finishOf), persons.get(r.id as string) ?? null,
    typeof r.concept_id === "string" ? conceptClips.get(r.concept_id) ?? null : null, brands.get(r.client_id as string)));
}

export async function getReel(clientId: string, reelId: string): Promise<Reel | null> {
  const { data, error } = await createServerSupabase().from(REELS).select(REEL_COLUMNS)
    .eq("client_id", clientId).eq("id", reelId).is("removed_at", null).maybeSingle();
  if (error) throw error;
  return data ? (await withShots([data as Row]))[0] : null;
}

/** What a finish run needs of its reel (D734): how it is finished now, and its product's name.
 *  One query, two columns. A reel that is gone reads as the defaults; its finish is then replaced or stopped elsewhere. */
export async function getReelFinishInfo(reelId: string): Promise<{ settings: FinishSettings; productName: string }> {
  const { data, error } = await createServerSupabase().from(REELS).select("finish_settings, product_name").eq("id", reelId).maybeSingle();
  if (error) throw error;
  const row = (data ?? {}) as Row;
  return { settings: readFinishSettings(row.finish_settings), productName: typeof row.product_name === "string" ? row.product_name : "" };
}

const text = (v: unknown): string => (typeof v === "string" ? v : "");

/** What a finish needs for its end card (D740), read only when the look is not None: one read of the
 *  reel, then its brand and its product in parallel. A product that is gone leaves `where` empty. */
export async function getReelEndInfo(reelId: string): Promise<{ words: EndWords | null; brandName: string; logoUrl: string | null; where: string }> {
  const supabase = createServerSupabase();
  const { data, error } = await supabase.from(REELS).select("client_id, product_id, end_card").eq("id", reelId).maybeSingle();
  if (error) throw error;
  const reel = (data ?? {}) as Row;
  const [brand, product] = await Promise.all([
    reel.client_id ? supabase.from("clients").select("name, logo_url").eq("id", reel.client_id).maybeSingle() : null,
    reel.product_id ? supabase.from("client_products").select("details, page_url").eq("id", reel.product_id).maybeSingle() : null,
  ]);
  if (brand?.error) throw brand.error;
  if (product?.error) throw product.error;
  const of = (brand?.data ?? {}) as Row;
  const item = (product?.data ?? null) as Row | null;
  return {
    words: readEndWords(reel.end_card), brandName: text(of.name), logoUrl: text(of.logo_url) || null,
    where: item ? whereToBuy(toDetails(item.details), text(item.page_url) || null) : "",
  };
}

/** Keeps the end card's words a model wrote, only while the reel has none: none written yet, or a line
 *  and a button that are both empty. Each is one conditional update, so words a person saves meanwhile
 *  are never written over. False when they got there first. */
export async function saveEndWordsIfEmpty(reelId: string, words: EndWords): Promise<boolean> {
  const write = () => createServerSupabase().from(REELS).update({ end_card: words }).eq("id", reelId);
  const first = await write().is("end_card", null).select("id");
  if (first.error) throw first.error;
  if ((first.data ?? []).length > 0) return true;
  const over = await write().eq("end_card->>line", "").eq("end_card->>button", "").select("id");
  if (over.error) throw over.error;
  return (over.data ?? []).length > 0;
}

/** Keeps the end card's words as a person typed them (D740), all three over what is kept. Null when the reel
 *  is not this brand's or is gone. */
export async function setReelEndWords(clientId: string, reelId: string, words: EndWords): Promise<EndWords | null> {
  const { data, error } = await createServerSupabase().from(REELS).update({ end_card: words })
    .eq("client_id", clientId).eq("id", reelId).is("removed_at", null).select("id");
  if (error) throw error;
  return (data ?? []).length > 0 ? words : null;
}

/** Keeps how a reel of this brand is finished (D734, D739). Written only when it changes what is kept
 *  (rule 4: the same tiles in another order do not); the finished file is not touched. The end card's
 *  two settings may be left out: the reel's own stay (D740). Gives the settings as they are now kept.
 *  Null when the reel is not this brand's or is gone. */
export async function setReelFinishSettings(clientId: string, reelId: string,
  settings: Omit<FinishSettings, "endCard" | "useName"> & Partial<Pick<FinishSettings, "endCard" | "useName">>): Promise<FinishSettings | null> {
  const supabase = createServerSupabase();
  const read = await supabase.from(REELS).select("finish_settings").eq("client_id", clientId).eq("id", reelId).is("removed_at", null).maybeSingle();
  if (read.error) throw read.error;
  if (!read.data) return null;
  const stored = (read.data as Row).finish_settings;
  const before = readFinishSettings(stored);
  const next: FinishSettings = { ...before, ...settings };
  if (sameFinishSettings(before, next)) return next;
  const kept = stored && typeof stored === "object" && !Array.isArray(stored) ? stored : {};
  const { data, error } = await supabase.from(REELS).update({ finish_settings: { ...kept, ...settings } })
    .eq("client_id", clientId).eq("id", reelId).is("removed_at", null).select("id");
  if (error) throw error;
  return (data ?? []).length > 0 ? next : null;
}

/** The board task's read: by id alone, with what drawing needs. Null when the reel is gone. */
export async function getReelForRun(reelId: string): Promise<{ reel: Reel; orgId: string; pictures: string[]; createdBy: string | null } | null> {
  const { data, error } = await createServerSupabase().from(REELS).select(REEL_COLUMNS).eq("id", reelId).is("removed_at", null).maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const row = data as Row;
  const [reel] = await withShots([row]);
  // The pictures are read once, by toReel.
  return { reel, orgId: row.org_id as string, pictures: reel.pictures, createdBy: (row.created_by as string | null) ?? null };
}

/** Whether a clip of this brand's reel is being made (its newest video run is running): the board's
 *  lock for the routes that do not read the whole reel. Null when the reel is not this brand's or is
 *  gone. Two reads at once. */
export async function reelClipMaking(clientId: string, reelId: string): Promise<boolean | null> {
  const [there, runs] = await Promise.all([
    createServerSupabase().from(REELS).select("id").eq("client_id", clientId).eq("id", reelId).is("removed_at", null).maybeSingle(),
    latestReelVideoRuns([reelId]),
  ]);
  if (there.error) throw there.error;
  if (!there.data) return null;
  return clipStateOf(runs.get(reelId) ?? null, Date.now()) === "making";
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
  const [credits, runs, brands, names, finishes] = await Promise.all([
    reelCredits(rows.map((r) => r.id as string)),
    latestReelVideoRuns(rows.map((r) => r.id as string)),
    supabase.from("clients").select("id, name, slug, logo_url").in("id", brandIds).then(({ data: found, error: failed }) => {
      if (failed) throw failed;
      return new Map(((found ?? []) as Array<{ id: string; name: string; slug: string; logo_url: string | null }>).map((c) => [c.id, c]));
    }),
    resolveDisplayNames(orgId, rows.flatMap((r) => (typeof r.created_by === "string" ? [r.created_by] : []))),
    finishesOrNone(rows.map((r) => r.id as string)),
  ]);
  const now = Date.now();
  const finishOf = new Map(finishes.map((f) => [f.version_id, f]));
  return rows.map((r) => {
    const brand = brands.get(r.client_id as string);
    const by = r.created_by as string | null;
    const run = runs.get(r.id as string) ?? null;
    // The finish of the reel's newest clip: the version its newest video run made, once that run succeeded.
    const finish = run?.status === "succeeded" && run.version_id ? finishOf.get(run.version_id) : undefined;
    const finishNow = finish ? finishStatusNow(finish, now) : null;
    return toReelRow(r, {
      clientName: brand?.name ?? "", clientSlug: brand?.slug ?? "", startedBy: (by && names.get(by)) || "",
      mine: by === userId, credits: credits.get(r.id as string) ?? 0, clip: clipStateOf(run, now),
      finish: finishNow,
      // Waiting for a logo (D740): what its finished file was made with, while a finish made now
      // would still wait. A brand that could not be found is never taken for one with no logo.
      waits: finishNow === "done" && readEndMade(finish?.made_with)?.state === "waiting" && endWaits(readFinishSettings(r.finish_settings), !brand || !!brand.logo_url),
    }, now);
  });
}

export async function setReelStatus(reelId: string, status: ReelStatus, error: string | null = null): Promise<void> {
  const { error: failed } = await createServerSupabase().from(REELS)
    .update({ status, error, updated_at: new Date().toISOString() }).eq("id", reelId);
  if (failed) throw failed;
}

/** Takes a reel for writing or drawing in one write, so two presses never draw it twice. Gives
 *  the token the run started for it must show; null when something is already writing or drawing
 *  it, or it is not this brand's. A new token means any run queued before it does nothing. */
export async function claimReel(clientId: string, reelId: string, status: "writing" | "drawing"): Promise<string | null> {
  const token = crypto.randomUUID();
  const { data, error } = await createServerSupabase().from(REELS)
    .update({ status, error: null, updated_at: new Date().toISOString(), run_token: token })
    .eq("client_id", clientId).eq("id", reelId).is("removed_at", null).or(freeFilter()).select("id");
  if (error) throw error;
  return (data ?? []).length > 0 ? token : null;
}

/** A run begins: true only when it holds the token of the reel's latest start and the reel is
 *  still waiting to be written or drawn. It also marks the reel as moving, so the 15 minutes a
 *  reel may go unchanged are counted from when its run began, not from when it was queued. */
export async function takeReel(reelId: string, token: string): Promise<boolean> {
  const { data, error } = await createServerSupabase().from(REELS).update({ updated_at: new Date().toISOString() })
    .eq("id", reelId).eq("run_token", token).in("status", ["writing", "drawing"]).is("removed_at", null).select("id");
  if (error) throw error;
  return (data ?? []).length > 0;
}

/** Settles a reel whose task died without saying so. Nothing changes once it is ready or failed,
 *  or, with a token, once the reel has been started again by another run. */
export async function failReelIfLive(reelId: string, error: string, token?: string): Promise<void> {
  let query = createServerSupabase().from(REELS)
    .update({ status: "failed", error, updated_at: new Date().toISOString() }).eq("id", reelId).in("status", ["writing", "drawing"]);
  if (token) query = query.eq("run_token", token);
  const { error: failed } = await query;
  if (failed) throw failed;
}

export async function setReelRunId(reelId: string, runId: string): Promise<void> {
  const { error } = await createServerSupabase().from(REELS).update({ trigger_run_id: runId }).eq("id", reelId);
  if (error) throw error;
}

/** Lays a script over the shots as they are now, by position: only the seconds, the sound, the
 *  line and who says it are written, so a word changed since the script was asked for is kept.
 *  One read, then one write per shot, together. */
export async function saveScript(reelId: string, shots: ShotText[]): Promise<void> {
  const supabase = createServerSupabase();
  const read = await supabase.from(SHOTS).select("position, details").eq("reel_id", reelId);
  if (read.error) throw read.error;
  const now = new Map(((read.data ?? []) as Array<{ position: number; details: Row | null }>).map((s) => [s.position, s.details ?? {}]));
  const results = await Promise.all(shots.map(({ seconds, sound, line, speaker }, position) =>
    supabase.from(SHOTS).update({ details: { ...(now.get(position) ?? shots[position]), seconds, sound, line, speaker } })
      .eq("reel_id", reelId).eq("position", position)));
  const failed = results.find((r) => r.error);
  if (failed?.error) throw failed.error;
}

/** Changes one of a shot's words. Never touches its sketch. "missing" when the reel or the shot
 *  is not this brand's; "busy" while the reel's script is being written (or is about to be), since
 *  the script would be laid over the change, or the change over the script. */
export function saveShotText(clientId: string, reelId: string, shotId: string, key: ShotTextKey, value: string | number): Promise<"saved" | "busy" | "missing"> {
  return saveShotChanges(clientId, reelId, shotId, { [key]: value });
}

/** Several of a shot's words in one write, laid over the words as they are now. Refused like one word is. */
export async function saveShotChanges(clientId: string, reelId: string, shotId: string, changes: Partial<ShotText>): Promise<"saved" | "busy" | "missing"> {
  const supabase = createServerSupabase();
  const owner = await supabase.from(REELS).select("id, status, updated_at").eq("client_id", clientId).eq("id", reelId).is("removed_at", null).maybeSingle();
  if (owner.error) throw owner.error;
  if (!owner.data) return "missing";
  const read = await supabase.from(SHOTS).select("details").eq("id", shotId).eq("reel_id", reelId).maybeSingle();
  if (read.error) throw read.error;
  if (!read.data) return "missing";
  const stored = (read.data as { details: Record<string, unknown> | null }).details ?? {};
  const reel = owner.data as { status: ReelStatus; updated_at: string };
  const status = reelStatusNow(reel.status, reel.updated_at, Date.now());
  if (status === "writing" || (isReelLive({ status }) && !Number(stored.seconds))) return "busy";
  const { data, error } = await supabase.from(SHOTS).update({ details: { ...stored, ...changes } }).eq("id", shotId).eq("reel_id", reelId).select("id");
  if (error) throw error;
  return (data ?? []).length > 0 ? "saved" : "missing";
}

/** Several shots' words in one go: one read of the reel, one read of its shots, then each shot's
 *  write together, each laid over its own stored words. Refused like saveShotChanges: "missing"
 *  when the reel or a shot is not this brand's, "busy" while the script is being written. An empty
 *  list is "saved" and reads nothing. */
export async function saveShotsChanges(clientId: string, reelId: string, list: Array<{ shotId: string; changes: Partial<ShotText> }>): Promise<"saved" | "busy" | "missing"> {
  if (list.length === 0) return "saved";
  const supabase = createServerSupabase();
  const owner = await supabase.from(REELS).select("id, status, updated_at").eq("client_id", clientId).eq("id", reelId).is("removed_at", null).maybeSingle();
  if (owner.error) throw owner.error;
  if (!owner.data) return "missing";
  const read = await supabase.from(SHOTS).select("id, details").eq("reel_id", reelId).in("id", list.map((c) => c.shotId));
  if (read.error) throw read.error;
  const stored = new Map(((read.data ?? []) as Array<{ id: string; details: Row | null }>).map((s) => [s.id, s.details ?? {}]));
  if (list.some((c) => !stored.has(c.shotId))) return "missing";
  const reel = owner.data as { status: ReelStatus; updated_at: string };
  const status = reelStatusNow(reel.status, reel.updated_at, Date.now());
  if (status === "writing" || (isReelLive({ status }) && list.some((c) => !Number(stored.get(c.shotId)?.seconds)))) return "busy";
  const results = await Promise.all(list.map((c) =>
    supabase.from(SHOTS).update({ details: { ...stored.get(c.shotId), ...c.changes } }).eq("id", c.shotId).eq("reel_id", reelId).select("id")));
  const failed = results.find((r) => r.error);
  if (failed?.error) throw failed.error;
  return results.every((r) => (r.data ?? []).length > 0) ? "saved" : "missing";
}

/** The reel has a shot the order did not name: one was added since the caller looked (migration 0129). */
export class ReelShotsChangedError extends Error {
  constructor(message = "the reel has a shot this order does not name") {
    super(message);
    this.name = "ReelShotsChangedError";
  }
}

const SHOTS_CHANGED_TEXT = "the reel has a shot this order does not name";

/** Sets a reel's shots to these ids, in this order, and deletes `remove` when given; no other shot is
 *  ever deleted (migration 0129). One atomic write. Throws ReelShotsChangedError when the reel has a
 *  shot that neither list names. */
export async function setReelShots(reelId: string, ids: string[], remove: string | null = null): Promise<void> {
  const { error } = await createServerSupabase().rpc("set_template_reel_shots", { p_reel_id: reelId, p_ids: ids, p_remove: remove });
  if (!error) return;
  if (typeof error.message === "string" && error.message.includes(SHOTS_CHANGED_TEXT)) throw new ReelShotsChangedError();
  throw error;
}

/** Adds a shot at place `at` (0 = first) of the reel's shots `ids`, as they are now: the row goes in
 *  last, then one write puts it in place. If that second write fails, for any reason (another
 *  shot was added at the same moment, or the database is down), the error is logged, the new shot
 *  stays last, and its id is still returned: it is on the board, so the add did not fail. An error
 *  from the insert itself is thrown. Returns the new shot's id. */
export async function insertReelShot(args: { orgId: string; reelId: string; at: number; text: ShotText; ids: string[] }): Promise<string> {
  const { orgId, reelId, at, text, ids } = args;
  const { data, error } = await createServerSupabase().from(SHOTS)
    .insert({ org_id: orgId, reel_id: reelId, position: ids.length, details: text }).select("id").single();
  if (error) throw error;
  const id = (data as { id: string }).id;
  try {
    await setReelShots(reelId, [...ids.slice(0, at), id, ...ids.slice(at)]);
  } catch (e) {
    // The row is in: an error now must not read as "could not add", or a retry adds it twice.
    console.error("[template-reel-shots] could not place the new shot; it stays last", { reelId, shotId: id, error: e });
  }
  return id;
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
