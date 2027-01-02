import "server-only";
import { randomUUID } from "node:crypto";
import type { ReelFinishListRow, ReelFinishRow } from "@/lib/db/types";
import { readClipRecord } from "@/lib/reels/clip/rows";
import { FINISH_AGAIN_FAILED, FINISH_STUCK_MS } from "@/lib/reels/constants";
import type { ClipLook, ClipTransitions, EndMade, FinishFault, FinishNote, FinishSettings, FinishStep, HeardWord, ShotText } from "@/lib/reels/schema";
import { createServerSupabase } from "@/lib/supabase/server";

// A reel's finished clips (migration 0130, D730): one row per clip version. Read and written through
// the service role, by the reel's reads, the finish route and the finish task. Every write after the
// claim is filtered by the run's token, so a run that a newer one replaced writes nothing.

const FINISHES = "reel_clip_finishes";
const COLUMNS = "id, org_id, reel_id, version_id, status, steps, words, output, error, faults, notes, trimmed, made_with, stressed, look, transitions, run_token, created_at, updated_at";
/** For the board and the lists, which poll: only what they show (rule 8). Of the kept transitions
 *  that is two small values, never the whole list: the first cut and the first cut's ranking (D740). */
const LIST_COLUMNS = "reel_id, version_id, status, steps, output, error, faults, notes, trimmed, made_with, updated_at, first_cut:transitions->cuts->0, first_ranked:transitions->ranked->0";
/** Postgres: a row with this unique value is already there. */
const TAKEN = "23505";

const stamp = () => new Date().toISOString();
const owned = (versionId: string, token: string) =>
  ({ version_id: versionId, run_token: token });

/** Takes a clip to finish and returns the new run's token. A clip that already has a finish is taken
 *  over only when that finish failed or has not moved for FINISH_STUCK_MS; with `redo` (Finish
 *  again, D734), a done one too. Its heard words and its ranking are kept; what the last run found is
 *  cleared, except with `redo`, where the finished file, what was found and what it was made with
 *  stay on the row until the new run replaces them, so a run that fails can put the reel back as it
 *  was (failFinishIfLive). Null when a live run holds it, or it is done and `redo` was not asked. */
export async function claimFinish(args: { orgId: string; reelId: string; versionId: string }, opts: { redo?: boolean } = {}): Promise<string | null> {
  const supabase = createServerSupabase();
  const token = randomUUID();
  const { error } = await supabase.from(FINISHES).insert({ org_id: args.orgId, reel_id: args.reelId, version_id: args.versionId, run_token: token });
  if (!error) return token;
  if (error.code !== TAKEN) throw error;
  const stuckBefore = new Date(Date.now() - FINISH_STUCK_MS).toISOString();
  const { data, error: failed } = await supabase.from(FINISHES)
    .update({ status: "working", steps: [], error: null, ...(opts.redo ? {} : { output: null, faults: [], notes: [], made_with: null }), run_token: token, updated_at: stamp() })
    .eq("version_id", args.versionId)
    .or(`status.eq.failed,${opts.redo ? "status.eq.done," : ""}and(status.eq.working,updated_at.lt.${stuckBefore})`)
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
/** The clip's ranking of words to stress (D734), kept like the heard words: asked for once per clip. */
export const saveFinishStressed = (versionId: string, token: string, stressed: number[]) => patch(versionId, token, { stressed });
/** What was found in the clip (D738), kept like the ranking: looked at once per clip. */
export const saveFinishLook = (versionId: string, token: string, look: ClipLook) => patch(versionId, token, { look });
/** The clip's cuts and the model's ranking of transitions for them (D739), kept like the ranking: asked once per clip. */
export const saveFinishTransitions = (versionId: string, token: string, transitions: ClipTransitions) => patch(versionId, token, { transitions });
/** `output` null: nothing was laid over the clip (no voice, or captions off). `faults`: what the captions say that
 *  the script does not; `notes`: what is only said under the clip. `madeWith`: the settings it was made with,
 *  and what its end card was made with (D740). */
export const completeFinish = (versionId: string, token: string, output: string | null, found: { notes: FinishNote[]; faults: FinishFault[] }, madeWith: FinishSettings & { end: EndMade }) =>
  patch(versionId, token, { status: "done", output, error: null, notes: found.notes, faults: found.faults, made_with: madeWith });
/** Fails the finish this run still holds, and only while it is working: a done finish is never undone.
 *  That holds for a finished reel being made again too (D734): what it had is still on the row (its
 *  earlier file, or what it was made with when captions were off; only a redo claim keeps either), so it
 *  goes back to finished as it was, never to "could not be finished", with a line that says so. */
export async function failFinishIfLive(versionId: string, token: string, error: string): Promise<void> {
  const { data, error: failed } = await createServerSupabase().from(FINISHES)
    .update({ status: "done", error: FINISH_AGAIN_FAILED, updated_at: stamp() })
    .eq("version_id", versionId).eq("run_token", token).eq("status", "working").or("output.not.is.null,made_with.not.is.null")
    .select("id");
  if (failed) throw failed;
  if ((data ?? []).length > 0) return;
  await patch(versionId, token, { status: "failed", error }, true);
}

/** The heard words, the ranking, what was found in the clip and its transitions, kept on its finish, for the board's
 *  preview (D734, D738, D739): four columns, read by the clip's version. Null when the clip has no finish.
 *  Never the run's token. */
export async function getFinishHeard(versionId: string): Promise<{ words: unknown; stressed: unknown; look: unknown; transitions: unknown } | null> {
  const { data, error } = await createServerSupabase().from(FINISHES).select("words, stressed, look, transitions").eq("version_id", versionId).maybeSingle();
  if (error) throw error;
  return (data as { words: unknown; stressed: unknown; look: unknown; transitions: unknown } | null) ?? null;
}

/** Every finish of these reels' clips, in one query. */
export async function listReelFinishes(reelIds: string[]): Promise<ReelFinishListRow[]> {
  if (reelIds.length === 0) return [];
  const { data, error } = await createServerSupabase().from(FINISHES).select(LIST_COLUMNS).in("reel_id", reelIds);
  if (error) throw error;
  return (data ?? []) as ReelFinishListRow[];
}

/** The brand's reels, not removed, with a finish whose end card waits for a logo (D740), each once. Two queries
 *  whatever their number, and one for a brand with no reels. */
export async function listWaitingReelIds(clientId: string): Promise<string[]> {
  const supabase = createServerSupabase();
  const reels = await supabase.from("template_reels").select("id").eq("client_id", clientId).is("removed_at", null);
  if (reels.error) throw reels.error;
  const ids = ((reels.data ?? []) as Array<{ id: string }>).map((r) => r.id);
  if (ids.length === 0) return [];
  const waiting = await supabase.from(FINISHES).select("reel_id").in("reel_id", ids).eq("made_with->end->>state", "waiting");
  if (waiting.error) throw waiting.error;
  return [...new Set(((waiting.data ?? []) as Array<{ reel_id: string }>).map((f) => f.reel_id))];
}

/** Every shot of the script a clip was made from, in shot order: the `clip.shots` kept with the
 *  version when it was made (never the board as it reads now, D732). None for a clip kept without them. */
export async function getClipShots(versionId: string): Promise<ShotText[]> {
  const { data, error } = await createServerSupabase().from("node_versions").select("inputs_used").eq("id", versionId).maybeSingle();
  if (error) throw error;
  return readClipRecord((data as { inputs_used: unknown } | null)?.inputs_used)?.shots ?? [];
}

/** The spoken lines of those shots, in order. */
export async function getClipScript(versionId: string): Promise<string[]> {
  return (await getClipShots(versionId)).map((s) => s.line.trim()).filter(Boolean);
}
