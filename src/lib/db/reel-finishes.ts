import "server-only";
import { randomUUID } from "node:crypto";
import type { ReelFinishListRow, ReelFinishRow } from "@/lib/db/types";
import { FINISH_STUCK_MS } from "@/lib/reels/constants";
import type { FinishStep, HeardWord } from "@/lib/reels/schema";
import { createServerSupabase } from "@/lib/supabase/server";

// A reel's finished clips (migration 0130, D730): one row per clip version. Read and written through
// the service role, by the reel's reads, the finish route and the finish task. Every write after the
// claim is filtered by the run's token, so a run that a newer one replaced writes nothing.

const FINISHES = "reel_clip_finishes";
const COLUMNS = "id, org_id, reel_id, version_id, status, steps, words, output, error, run_token, created_at, updated_at";
/** For the board and the lists, which poll: only what they show (rule 8). */
const LIST_COLUMNS = "reel_id, version_id, status, steps, output, error, updated_at";
/** Postgres: a row with this unique value is already there. */
const TAKEN = "23505";

const stamp = () => new Date().toISOString();
const owned = (versionId: string, token: string) =>
  ({ version_id: versionId, run_token: token });

/** Takes a clip to finish and returns the new run's token. A clip that already has a finish is taken
 *  over only when that finish failed or has not moved for FINISH_STUCK_MS; its heard words are kept.
 *  Null when a live run holds it. */
export async function claimFinish(args: { orgId: string; reelId: string; versionId: string }): Promise<string | null> {
  const supabase = createServerSupabase();
  const token = randomUUID();
  const { error } = await supabase.from(FINISHES).insert({ org_id: args.orgId, reel_id: args.reelId, version_id: args.versionId, run_token: token });
  if (!error) return token;
  if (error.code !== TAKEN) throw error;
  const stuckBefore = new Date(Date.now() - FINISH_STUCK_MS).toISOString();
  const { data, error: failed } = await supabase.from(FINISHES)
    .update({ status: "working", steps: [], error: null, run_token: token, updated_at: stamp() })
    .eq("version_id", args.versionId)
    .or(`status.eq.failed,and(status.eq.working,updated_at.lt.${stuckBefore})`)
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
/** `output` null: nothing was laid over the clip (no voice). */
export const completeFinish = (versionId: string, token: string, output: string | null) =>
  patch(versionId, token, { status: "done", output, error: null });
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
