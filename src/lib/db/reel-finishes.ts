import "server-only";
import { randomUUID } from "node:crypto";
import type { ReelFinishListRow, ReelFinishRow } from "@/lib/db/types";
import { readClipRecord } from "@/lib/reels/clip/rows";
import { FINISH_STUCK_MS } from "@/lib/reels/constants";
import { readFinishSettings } from "@/lib/reels/finish/rows";
import type { FinishFault, FinishNote, FinishStep, HeardWord } from "@/lib/reels/schema";
import { createServerSupabase } from "@/lib/supabase/server";

// A reel's finished clips (migration 0130, D730): one row per clip version. Read and written through
// the service role, by the reel's reads, the finish route and the finish task. Every write after the
// claim is filtered by the run's token, so a run that a newer one replaced writes nothing.

const FINISHES = "reel_clip_finishes";
const COLUMNS = "id, org_id, reel_id, version_id, status, steps, words, output, error, faults, notes, kept, as_made, run_token, created_at, updated_at";
/** For the board and the lists, which poll: only what they show (rule 8). */
const LIST_COLUMNS = "reel_id, version_id, status, steps, output, error, faults, notes, kept, as_made, updated_at";
/** Postgres: a row with this unique value is already there. */
const TAKEN = "23505";

const stamp = () => new Date().toISOString();
const owned = (versionId: string, token: string) =>
  ({ version_id: versionId, run_token: token });

/** Takes a clip to finish and returns the new run's token. A clip that already has a finish is taken
 *  over only when that finish failed, was stopped by the check, or has not moved for FINISH_STUCK_MS;
 *  with `redo`, a done one too (captions turned off or on). Its heard words are kept; what the last
 *  run found is cleared. `kept`: the person keeps the reel with its faults (D732).
 *  Null when a live run holds it, or it is done and `redo` was not asked. */
export async function claimFinish(args: { orgId: string; reelId: string; versionId: string }, opts: { kept?: boolean; redo?: boolean } = {}): Promise<string | null> {
  const supabase = createServerSupabase();
  const token = randomUUID();
  const { error } = await supabase.from(FINISHES).insert({ org_id: args.orgId, reel_id: args.reelId, version_id: args.versionId, run_token: token });
  if (!error) return token;
  if (error.code !== TAKEN) throw error;
  const stuckBefore = new Date(Date.now() - FINISH_STUCK_MS).toISOString();
  const { data, error: failed } = await supabase.from(FINISHES)
    .update({ status: "working", steps: [], error: null, output: null, faults: [], notes: [], as_made: null, kept: opts.kept ?? false, run_token: token, updated_at: stamp() })
    .eq("version_id", args.versionId)
    .or(`status.eq.failed,status.eq.stopped,${opts.redo ? "status.eq.done," : ""}and(status.eq.working,updated_at.lt.${stuckBefore})`)
    .select("id");
  if (failed) throw failed;
  return (data ?? []).length > 0 ? token : null;
}

/** The row, for the run that owns it. Null when it is gone or a newer run has taken it. */
export async function getFinishForRun(versionId: string, token: string): Promise<ReelFinishRow | null> {
  const { data, error } = await createServerSupabase().from(FINISHES).select(COLUMNS)
    .eq("version_id", versionId).eq("run_token", token).maybeSingle();
  if (error) throw error;
  return (data as ReelFinishRow | null) ?? null;
}

async function patch(versionId: string, token: string, values: Record<string, unknown>, onlyWorking = false): Promise<void> {
  const where = owned(versionId, token);
  let query = createServerSupabase().from(FINISHES).update({ ...values, updated_at: stamp() })
    .eq("version_id", where.version_id).eq("run_token", where.run_token);
  if (onlyWorking) query = query.eq("status", "working");
  const { error } = await query;
  if (error) throw error;
}

/** What was heard, kept before anything else is done with it: listening is paid for once per clip. */
export const saveFinishWords = (versionId: string, token: string, words: HeardWord[]) => patch(versionId, token, { words });
export const setFinishSteps = (versionId: string, token: string, steps: FinishStep[]) => patch(versionId, token, { steps });
/** What a finished run leaves beside its file. `asMade`: why nothing was laid over the clip. */
export type FinishOutcome = { asMade: "no-voice" | "captions-off" | null; notes: FinishNote[]; faults: FinishFault[] };
/** `output` null: nothing was laid over the clip, and `asMade` says why. `faults` only on a reel kept with them. */
export const completeFinish = (versionId: string, token: string, output: string | null, outcome: FinishOutcome) =>
  patch(versionId, token, { status: "done", output, error: null, as_made: outcome.asMade, notes: outcome.notes, faults: outcome.faults });
/** The check stopped it before its file was made (D732). Only while this run is working it. */
export const stopFinish = (versionId: string, token: string, faults: FinishFault[], notes: FinishNote[]) =>
  patch(versionId, token, { status: "stopped", faults, notes }, true);
/** Fails the finish this run still holds, and only while it is working: a done finish is never undone. */
export const failFinishIfLive = (versionId: string, token: string, error: string) =>
  patch(versionId, token, { status: "failed", error }, true);

/** Every finish of these reels' clips, in one query. */
export async function listReelFinishes(reelIds: string[]): Promise<ReelFinishListRow[]> {
  if (reelIds.length === 0) return [];
  const { data, error } = await createServerSupabase().from(FINISHES).select(LIST_COLUMNS).in("reel_id", reelIds);
  if (error) throw error;
  return (data ?? []) as ReelFinishListRow[];
}

/** The spoken lines of the script a clip was made from, in shot order: the `clip.shots` kept with the
 *  version when it was made (never the board as it reads now, D732). None for a clip kept without them. */
export async function getClipScript(versionId: string): Promise<string[]> {
  const { data, error } = await createServerSupabase().from("node_versions").select("inputs_used").eq("id", versionId).maybeSingle();
  if (error) throw error;
  const shots = readClipRecord((data as { inputs_used: unknown } | null)?.inputs_used)?.shots ?? [];
  return shots.map((s) => s.line.trim()).filter(Boolean);
}

/** What a person chose for a reel's finish (`template_reels.finish_settings`, migration 0131). */
export async function getReelFinishSettings(reelId: string): Promise<{ captionsOff: boolean }> {
  const { data, error } = await createServerSupabase().from("template_reels").select("finish_settings").eq("id", reelId).maybeSingle();
  if (error) throw error;
  return readFinishSettings((data as { finish_settings: unknown } | null)?.finish_settings);
}

/** Captions are the only setting so far, so the whole column is written. */
export async function setReelCaptions(clientId: string, reelId: string, off: boolean): Promise<void> {
  const { error } = await createServerSupabase().from("template_reels").update({ finish_settings: off ? { captions: "off" } : {} })
    .eq("client_id", clientId).eq("id", reelId);
  if (error) throw error;
}
