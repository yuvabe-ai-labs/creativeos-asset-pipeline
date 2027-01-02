import "server-only";
import { createServerSupabase } from "@/lib/supabase/server";
import type { GenerationRow, RecordOnlyType, ReelVideoRun } from "./types";
import type { ProviderBill } from "@/lib/ai-models/types";
import { getReservationAmounts } from "./credit-transactions";
import type { GenerationRow as ImpersonationGenerationRow } from "@/lib/auth/impersonation-audit-view";
import { isUuid } from "@/lib/avatars/utils";
import { AVATAR_VOICE_PREVIEW_SLOT } from "@/lib/avatars/constants";
import { IMAGE_RUN_MAX_AGE_MS } from "@/lib/image-gen/constants";
import { CLIP_STOPPED, CLIP_STUCK_MS, REEL_PERSON_SLOT } from "@/lib/reels/constants";

// Real settled credits per version, keyed by version_id — for the node focus views' usage
// popovers, which used to recompute an estimate client-side from paramsUsed.tokensUsed. That
// recompute could drift from what was actually charged (the credit ledger is the source of
// truth); this reads the real settlement instead. null/absent for legacy versions that predate
// the credit system (no matching succeeded generation) — callers show "—" for those, not 0.
export async function getCreditsChargedByVersionIds(
  versionIds: string[],
): Promise<Map<string, number>> {
  if (versionIds.length === 0) return new Map();
  const supabase = createServerSupabase();
  const { data, error } = await supabase
    .from("generations")
    .select("version_id, credits_charged")
    .in("version_id", versionIds)
    .not("credits_charged", "is", null);
  if (error) throw error;
  // A version can be charged by several generations (a dub, then each lip sync on it, D375):
  // sum them, never keep the last.
  const sums = new Map<string, number>();
  for (const r of data as { version_id: string | null; credits_charged: number | null }[]) {
    if (r.version_id === null || r.credits_charged === null) continue;
    sums.set(r.version_id, (sums.get(r.version_id) ?? 0) + r.credits_charged);
  }
  return sums;
}

export async function insertGeneration(input: {
  // Exactly one owner: a canvas node, or an avatar (Avatar Studio images, D291).
  nodeId?: string;
  avatarId?: string;
  // or a script, for a storyboard panel (D338)
  scriptId?: string;
  // or a reel made from a template, for a rough sketch (D700)
  reelId?: string;
  orgId: string;
  clientId?: string;
  userId?: string;
  userEmail?: string | null;
  type: GenerationRow["type"];
  modelUsed?: string;
  paramsSnapshot?: Record<string, unknown>;
  inputsSnapshot?: Record<string, unknown>;
  /** D557 — the price row the run is reserved and charged with. */
  modelPriceId?: string;
}): Promise<GenerationRow> {
  if (!input.nodeId && !input.avatarId && !input.scriptId && !input.reelId) {
    throw new Error("A generation must belong to a node or an avatar, a script or a reel.");
  }
  const supabase = createServerSupabase();
  const { data, error } = await supabase
    .from("generations")
    .insert({
      node_id: input.nodeId ?? null,
      avatar_id: input.avatarId ?? null,
      // Only when set: every other generation keeps working on a database without migration 0053.
      ...(input.scriptId ? { script_id: input.scriptId } : {}),
      // Only when set: every other generation keeps working on a database without migration 0127.
      ...(input.reelId ? { reel_id: input.reelId } : {}),
      org_id: input.orgId,
      client_id: input.clientId ?? null,
      user_id: input.userId ?? null,
      // Lightweight snapshot for support/debugging — who kicked this off, captured once
      // at creation. Not overwritten later: succeedGeneration only touches `meta` when
      // explicitly given a value, so this survives completion.
      meta: input.userEmail ? { email: input.userEmail } : null,
      type: input.type,
      status: "running",
      model_used: input.modelUsed ?? null,
      params_snapshot: input.paramsSnapshot ?? {},
      inputs_snapshot: input.inputsSnapshot ?? {},
      // Migration 0076 (generations.model_price_id) must be applied before this code runs: every caller sets the field.
      ...(input.modelPriceId ? { model_price_id: input.modelPriceId } : {}),
    })
    .select()
    .single();
  if (error) throw error;
  return data as GenerationRow;
}

export async function succeedGeneration(input: {
  generationId: string;
  versionId?: string;
  costUsd?: number;
  creditsCharged?: number;
  tokensUsed?: Record<string, unknown> | null;
  outputSnapshot?: string;
  meta?: Record<string, unknown>;
  /** D558 — what the provider reported for the run. Untouched when omitted. */
  providerBill?: ProviderBill | null;
}): Promise<void> {
  const supabase = createServerSupabase();
  const update: Record<string, unknown> = {
    status: "succeeded",
    version_id: input.versionId ?? null,
    cost_usd: input.costUsd ?? null,
    credits_charged: input.creditsCharged ?? null,
    updated_at: new Date().toISOString(),
  };
  // Real settlement-time token usage — the actual figure charged against, not the
  // pre-generation estimate. Previously this was written only onto node_versions.params_used
  // (a join away); mirroring it here too means the admin generations list can read it
  // straight off generations without a join.
  if (input.tokensUsed !== undefined) update.tokens_used = input.tokensUsed;
  if (input.outputSnapshot !== undefined) update.output_snapshot = input.outputSnapshot;
  // Only touch meta when explicitly given a new value — insertGeneration already set it
  // (e.g. the creator's email) and an unconditional overwrite here would silently wipe
  // that out on every completion, since most callers never pass meta.
  if (input.meta !== undefined) update.meta = input.meta;
  if (input.providerBill !== undefined) update.provider_bill = input.providerBill;

  const { error } = await supabase
    .from("generations")
    .update(update)
    .eq("id", input.generationId);
  if (error) throw error;
}

export async function failGeneration(input: {
  generationId: string;
  error: string;
}): Promise<void> {
  const supabase = createServerSupabase();
  const { error } = await supabase
    .from("generations")
    .update({
      status: "failed",
      error: input.error,
      updated_at: new Date().toISOString(),
    })
    .eq("id", input.generationId);
  if (error) throw error;
}

export async function getGeneration(id: string): Promise<GenerationRow> {
  const supabase = createServerSupabase();
  const { data, error } = await supabase
    .from("generations")
    .select("*")
    .eq("id", id)
    .single();
  if (error) throw error;
  return data as GenerationRow;
}

export type GenerationForSettle = Pick<GenerationRow, "id" | "org_id" | "model_used" | "model_price_id" | "created_at">;

/** The columns a run's settle prices it with: its row, its model and when it started. */
export async function getGenerationForSettle(id: string): Promise<GenerationForSettle> {
  const supabase = createServerSupabase();
  const { data, error } = await supabase
    .from("generations")
    .select("id, org_id, model_used, model_price_id, created_at")
    .eq("id", id)
    .single();
  if (error) throw error;
  return data as GenerationForSettle;
}

/** D366 — whether this node has a generation still running: one at a time per node. */
export async function hasRunningGeneration(nodeId: string, nowMs: number = Date.now()): Promise<boolean> {
  // D366 — an image row still `running` past IMAGE_RUN_MAX_AGE_MS is stuck (its task can no
  // longer report), so it must not lock the node: it does not count. Other kinds are unchanged.
  const imageCutoff = new Date(nowMs - IMAGE_RUN_MAX_AGE_MS).toISOString();
  const supabase = createServerSupabase();
  const { data, error } = await supabase
    .from("generations")
    .select("id")
    .eq("node_id", nodeId)
    .eq("status", "running")
    .or(`type.neq.image,created_at.gte.${imageCutoff}`)
    .limit(1);
  if (error) throw error;
  return (data ?? []).length > 0;
}

/** The latest generation of the given types for each node, newest first per node (one query). */
export async function listLatestGenerations(
  nodeIds: string[],
  types: GenerationRow["type"][],
): Promise<Array<Pick<GenerationRow, "node_id" | "type" | "status" | "error" | "created_at">>> {
  if (nodeIds.length === 0) return [];
  const { data, error } = await createServerSupabase()
    .from("generations")
    .select("node_id, type, status, error, created_at")
    .in("node_id", nodeIds)
    .in("type", types)
    .order("created_at", { ascending: false })
    .limit(nodeIds.length * 10);
  if (error) throw error;
  const seen = new Set<string>();
  const out: Array<Pick<GenerationRow, "node_id" | "type" | "status" | "error" | "created_at">> = [];
  for (const row of (data ?? []) as Array<Pick<GenerationRow, "node_id" | "type" | "status" | "error" | "created_at">>) {
    if (!row.node_id || seen.has(row.node_id)) continue;
    seen.add(row.node_id);
    out.push(row);
  }
  return out;
}

// The admin org page lists jobs. Record-only rows (D560: a Copilot reply, a KB build) charge
// nothing and are not jobs, so the count and the list both leave them out.
export async function countGenerationsForOrg(orgId: string): Promise<number> {
  const supabase = createServerSupabase();
  const { count, error } = await supabase
    .from("generations")
    .select("*", { count: "exact", head: true })
    .eq("org_id", orgId)
    .eq("record_only", false);
  if (error) throw error;
  return count ?? 0;
}

export type GenerationForOrgList = GenerationRow & {
  // The pre-generation reservation amount, read back from credit_transactions — the source
  // of truth, never duplicated onto the generations row itself. null when no reservation
  // was ever made for this generation.
  estimated_credits: number | null;
};

export type GenerationsPage = { rows: GenerationForOrgList[]; total: number };

const GENERATIONS_PAGE_SIZES = [10, 20, 30, 40, 50] as const;
export type GenerationsPageSize = (typeof GENERATIONS_PAGE_SIZES)[number];

export function isGenerationsPageSize(v: number): v is GenerationsPageSize {
  return (GENERATIONS_PAGE_SIZES as readonly number[]).includes(v);
}

// On-demand server-side pagination — the admin generations list previously fetched a flat
// `.limit(100)` and paginated client-side; this instead fetches exactly one page at a time
// via `.range()`, with an exact count for the pager. `query` filters on
// model_used (case-insensitive substring); `sort` matches src/lib/list/filter-sort.ts's
// SortKey so the same toolbar semantics apply, just executed by Postgres instead of JS.
export async function listGenerationsForOrgPage(
  orgId: string,
  options: {
    page: number;
    pageSize: GenerationsPageSize;
    query?: string;
    sort?: "recent" | "name";
  },
): Promise<GenerationsPage> {
  const supabase = createServerSupabase();
  const { page, pageSize, query, sort = "recent" } = options;
  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;

  let q = supabase
    .from("generations")
    .select("*", { count: "exact" })
    .eq("org_id", orgId)
    .eq("record_only", false);
  if (query?.trim()) q = q.ilike("model_used", `%${query.trim()}%`);
  q =
    sort === "name"
      ? q.order("model_used", { ascending: true })
      : q.order("created_at", { ascending: false });

  const { data, count, error } = await q.range(from, to);
  if (error) throw error;

  const rows = (data ?? []) as GenerationRow[];
  const reservations = await getReservationAmounts(rows.map((r) => r.id));

  return {
    rows: rows.map((g) => ({
      ...g,
      estimated_credits: reservations.get(g.id) ?? null,
    })),
    total: count ?? 0,
  };
}

// Generations for an org since a point in time — the read side of the impersonation
// audit view (D141). generations.user_id is the REAL operator even while impersonating,
// which is what makes correlating them to an impersonation session possible at all.
//
// Deviation from the plan brief: generations carries org_id directly (added by the RLS
// backstop, migration 0014) — the same column listGenerationsForOrgPage above filters on
// — so this scopes the same way rather than joining through nodes/canvases/clients; no
// such join exists anywhere in this file. The plan also asked for `credits_consumed`,
// which no longer exists: migration 0019 renamed it to `cost_usd` because it "has always
// held raw USD, never credits, despite the name", and added `credits_charged` for the
// real settled credit amount. `credits_charged` is therefore what the view wants, and it
// is carried under that name rather than aliased back — reviving the old name is exactly
// the confusion 0019 existed to end.
//
// Record-only rows (D560) are kept here, unlike the admin list: the audit shows every provider
// call the operator made while impersonating, and a Copilot reply or a KB build is one of them.
export async function listGenerationsInWindowForOrg(
  orgId: string,
  fromISO: string,
): Promise<ImpersonationGenerationRow[]> {
  const supabase = createServerSupabase();
  const { data, error } = await supabase
    .from("generations")
    .select(
      "node_id, type, model_used, status, credits_charged, user_id, created_at",
    )
    .eq("org_id", orgId)
    .gte("created_at", fromISO)
    .order("created_at", { ascending: true });
  if (error) throw error;
  return (data ?? []) as unknown as ImpersonationGenerationRow[];
}

// ── Avatar-owned generations (D291) ───────────────────────────────────────────

/** One generation of one avatar. Null for a malformed id, a missing row, or another avatar's. */
export async function getAvatarGeneration(
  avatarId: string,
  generationId: string,
): Promise<GenerationRow | null> {
  if (!isUuid(avatarId) || !isUuid(generationId)) return null;
  const supabase = createServerSupabase();
  const { data, error } = await supabase
    .from("generations")
    .select("*")
    .eq("id", generationId)
    .eq("avatar_id", avatarId)
    .maybeSingle();
  if (error) throw error;
  return (data as GenerationRow | null) ?? null;
}

export async function listAvatarGenerations(avatarId: string): Promise<GenerationRow[]> {
  if (!isUuid(avatarId)) return [];
  const supabase = createServerSupabase();
  const { data, error } = await supabase
    .from("generations")
    .select("*")
    .eq("avatar_id", avatarId)
    // D560: a record-only row is a cost record, not one of the avatar's pictures.
    .eq("record_only", false)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data ?? []) as GenerationRow[];
}

/** The avatar's most recent voice preview (D294), in any state. Null when none was ever made. */
export async function getLatestAvatarVoicePreview(avatarId: string): Promise<GenerationRow | null> {
  if (!isUuid(avatarId)) return null;
  const supabase = createServerSupabase();
  const { data, error } = await supabase
    .from("generations")
    .select("*")
    .eq("avatar_id", avatarId)
    .eq("inputs_snapshot->>slot", AVATAR_VOICE_PREVIEW_SLOT)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  return (data as GenerationRow | null) ?? null;
}

/** D466 — the most recent voice preview of each of these avatars, in one query (a share freezes
 *  every cast member's at once). Avatars with none are absent from the map. */
export async function getLatestAvatarVoicePreviews(avatarIds: string[]): Promise<Map<string, GenerationRow>> {
  const ids = [...new Set(avatarIds.filter(isUuid))];
  const latest = new Map<string, GenerationRow>();
  if (ids.length === 0) return latest;
  const supabase = createServerSupabase();
  const { data, error } = await supabase
    .from("generations")
    .select("*")
    .in("avatar_id", ids)
    .eq("inputs_snapshot->>slot", AVATAR_VOICE_PREVIEW_SLOT)
    .order("created_at", { ascending: false });
  if (error) throw error;
  for (const row of (data ?? []) as GenerationRow[]) {
    if (row.avatar_id && !latest.has(row.avatar_id)) latest.set(row.avatar_id, row);
  }
  return latest;
}

/** Credits actually charged for this avatar — its images and voice previews — the ledger's
 *  settled amounts. An avatar created from a template reel was paid for by that reel: its run
 *  counts in the reel's credits and not here (D713). */
export async function sumAvatarCredits(avatarId: string): Promise<number> {
  if (!isUuid(avatarId)) return 0;
  const supabase = createServerSupabase();
  const { data, error } = await supabase
    .from("generations")
    .select("credits_charged")
    .eq("avatar_id", avatarId)
    .is("reel_id", null)
    .eq("status", "succeeded");
  if (error) throw error;
  return sumCharged(data);
}

/**
 * D653 — what scripting has cost this client: every settled run owned by one of its scripts
 * (storyboard panels, location plates), across all its scripts. The brand total shown on the
 * Scripts page; a canvas counts only its own nodes. Writing a script is record-only (D560), so it
 * adds nothing. Avatars are not counted here.
 */
export async function sumScriptingCredits(clientId: string): Promise<number> {
  const supabase = createServerSupabase();
  const { data, error } = await supabase
    .from("generations")
    .select("credits_charged")
    .eq("client_id", clientId)
    .not("script_id", "is", null)
    .is("node_id", null)
    .eq("status", "succeeded")
    .eq("record_only", false);
  if (error) throw error;
  return sumCharged(data);
}

/**
 * D654 — what avatars have cost this client: every settled run owned by one of its avatars (face,
 * profile sheet, edits, voice previews), across all its avatars. The brand total shown on the
 * Avatars page, beside the scripting total on the Scripts page (D653). A run has one owner, so an
 * avatar made while scripting counts here and never under scripting. The one run with two owners
 * is an avatar created from a template reel: it counts in the reel's credits only (D713).
 */
export async function sumClientAvatarCredits(clientId: string): Promise<number> {
  const supabase = createServerSupabase();
  const { data, error } = await supabase
    .from("generations")
    .select("credits_charged")
    .eq("client_id", clientId)
    .not("avatar_id", "is", null)
    .is("node_id", null)
    .is("reel_id", null)
    .eq("status", "succeeded")
    .eq("record_only", false);
  if (error) throw error;
  return sumCharged(data);
}

/** Settled credits over ledger rows; a row from before the credit system has none and counts 0. */
function sumCharged(rows: unknown[] | null): number {
  return ((rows ?? []) as { credits_charged: number | null }[]).reduce(
    (sum, row) => sum + (row.credits_charged ?? 0),
    0,
  );
}

/** D560: a provider call that charges no credits, kept so we know what it cost us. No ledger rows. */
export async function insertRecordOnlyGeneration(input: {
  orgId: string;
  clientId?: string | null;
  userId?: string | null;
  userEmail?: string | null;
  nodeId?: string | null;
  avatarId?: string | null;
  scriptId?: string | null;
  type: RecordOnlyType;
  modelUsed: string;
  modelPriceId: string | null;
  costUsd: number | null;
  providerBill: ProviderBill;
  tokensUsed?: Record<string, unknown> | null;
}): Promise<void> {
  const { error } = await createServerSupabase().from("generations").insert({
    org_id: input.orgId,
    client_id: input.clientId ?? null,
    user_id: input.userId ?? null,
    // generations has no user_email column: the creator's email lives in meta, as insertGeneration does.
    meta: input.userEmail ? { email: input.userEmail } : null,
    node_id: input.nodeId ?? null,
    avatar_id: input.avatarId ?? null,
    script_id: input.scriptId ?? null,
    type: input.type,
    model_used: input.modelUsed,
    model_price_id: input.modelPriceId,
    status: "succeeded",
    record_only: true,
    cost_usd: input.costUsd,
    credits_charged: 0,
    provider_bill: input.providerBill,
    tokens_used: input.tokensUsed ?? null,
    // generations has no completed_at column; updated_at is the finish time of a row written once.
    updated_at: new Date().toISOString(),
  });
  if (error) throw new Error(`insertRecordOnlyGeneration: ${error.message}`);
}

// ── Reel-owned video runs (D711) ──────────────────────────────────────────────

/** Each reel's newest video run (one row per reel, through the SQL function of migration 0128, so the row limit never cuts it). A failed read throws. */
export async function latestReelVideoRuns(reelIds: string[]): Promise<Map<string, ReelVideoRun>> {
  const runs = new Map<string, ReelVideoRun>();
  if (reelIds.length === 0) return runs;
  const { data, error } = await createServerSupabase().rpc("template_reel_latest_video", { p_reel_ids: reelIds });
  if (error) throw error;
  for (const row of (data ?? []) as ReelVideoRun[]) runs.set(row.reel_id, row);
  return runs;
}

/** Each reel's own person picture (D715): the newest settled picture run made for it as its person,
 *  with the description it was made from. One read for a page of reels. */
export async function reelPersons(reelIds: string[]): Promise<Map<string, { url: string; description: string }>> {
  const found = new Map<string, { url: string; description: string }>();
  if (reelIds.length === 0) return found;
  const { data, error } = await createServerSupabase()
    .from("generations")
    .select("reel_id, output_snapshot, description:inputs_snapshot->>description")
    .in("reel_id", reelIds)
    .eq("type", "image")
    .eq("status", "succeeded")
    .eq("inputs_snapshot->>slot", REEL_PERSON_SLOT)
    .order("created_at", { ascending: true });
  if (error) throw error;
  // Oldest first, so the newest is the one left standing.
  for (const row of (data ?? []) as unknown as { reel_id: string; output_snapshot: string | null; description: string | null }[]) {
    if (row.output_snapshot) found.set(row.reel_id, { url: row.output_snapshot, description: row.description ?? "" });
  }
  return found;
}

/** True when the insert failed on `generations_one_reel_video_running`: a clip is already being made for the reel. */
export function isReelVideoBusy(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const { code, message, details } = error as { code?: unknown; message?: unknown; details?: unknown };
  return code === "23505" && [message, details].some((t) => typeof t === "string" && t.includes("generations_one_reel_video_running"));
}

/** A reel's video run still `running` past CLIP_STUCK_MS is failed (the caller refunds it): one write decides. Its id and agency, or null when there is none. */
export async function failStaleReelVideo(reelId: string, nowMs: number = Date.now()): Promise<{ generationId: string; orgId: string } | null> {
  const cutoff = new Date(nowMs - CLIP_STUCK_MS).toISOString();
  const { data, error } = await createServerSupabase()
    .from("generations")
    .update({ status: "failed", error: CLIP_STOPPED, updated_at: new Date(nowMs).toISOString() })
    .eq("reel_id", reelId)
    .eq("type", "video")
    .eq("status", "running")
    .lt("created_at", cutoff)
    .select("id, org_id");
  if (error) throw error;
  const row = ((data ?? []) as Array<{ id: string; org_id: string }>)[0];
  return row ? { generationId: row.id, orgId: row.org_id } : null;
}

/** D744 — a running run's inputs_snapshot; null when the run is gone or no longer running. */
export async function getRunningInputs(generationId: string): Promise<Record<string, unknown> | null> {
  const { data, error } = await createServerSupabase()
    .from("generations")
    .select("inputs_snapshot")
    .eq("id", generationId)
    .eq("status", "running")
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  return ((data as { inputs_snapshot: Record<string, unknown> | null }).inputs_snapshot) ?? {};
}

/** D744 — replaces a run's inputs_snapshot, only while it is still running. False when it no longer is (nothing was written). */
export async function setRunningInputs(generationId: string, inputs: Record<string, unknown>): Promise<boolean> {
  const { data, error } = await createServerSupabase()
    .from("generations")
    .update({ inputs_snapshot: inputs })
    .eq("id", generationId)
    .eq("status", "running")
    .select("id");
  if (error) throw error;
  return (data ?? []).length > 0;
}
