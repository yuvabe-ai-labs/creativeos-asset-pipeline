import "server-only";
import { createServerSupabase } from "@/lib/supabase/server";
import type { NodeVersionRow, ReelVersionRow } from "./types";

// The version log (append-only) + the active-pointer move. Shared by every
// node type's writeVersion/setActive step.

export async function insertVersion(input: {
  // Exactly one owner: a canvas node, or a reel (a finished clip, migration 0128, D702).
  nodeId?: string;
  reelId?: string;
  inputsUsed?: Record<string, unknown>;
  paramsUsed?: Record<string, unknown>;
  modelUsed?: string | null;
  output?: unknown;
  error?: string | null;
  note?: string | null;
  operator?: string | null;
  // R11.1: the MAKER, as a real user reference. `operator` above is the legacy free-text
  // column — never written for generated versions (historically it only ever held the
  // literal "duplicate"), kept only so pre-migration rows still read (R11.4).
  operatorUserId?: string | null;
}): Promise<NodeVersionRow> {
  if (!input.nodeId === !input.reelId) throw new Error("A version must belong to a node or to a reel, not both and not neither.");
  const supabase = createServerSupabase();
  const { data, error } = await supabase
    .from("node_versions")
    .insert({
      node_id: input.nodeId ?? null,
      // Only when set: every canvas version keeps working on a database without migration 0128.
      ...(input.reelId ? { reel_id: input.reelId } : {}),
      inputs_used: input.inputsUsed ?? {},
      params_used: input.paramsUsed ?? {},
      model_used: input.modelUsed ?? null,
      output: input.output ?? null,
      // D22: freeze the model's raw output. Written ONCE here, never touched by
      // updateActiveVersionOutput — so a later manual edit to `output` leaves this
      // intact, preserving the generated -> shipped diff. Null on failed attempts
      // (no generation happened).
      generated_output: input.output ?? null,
      error: input.error ?? null,
      note: input.note ?? null,
      operator: input.operator ?? null,
      operator_user_id: input.operatorUserId ?? null,
    })
    .select()
    .single();
  if (error) throw error;
  return data as NodeVersionRow;
}

/** D454 — a storyboard Composite's v1 record (`inputs_used` with `source: "storyboard"`): the
 *  panel's prompt and pictures, which Generate reads back to redraw it as the panel was drawn. */
export async function getStoryboardVersionInputs(nodeId: string): Promise<Record<string, unknown> | null> {
  const supabase = createServerSupabase();
  const { data, error } = await supabase
    .from("node_versions")
    .select("inputs_used")
    .eq("node_id", nodeId)
    .eq("inputs_used->>source", "storyboard")
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  return (data?.inputs_used as Record<string, unknown> | undefined) ?? null;
}

// Move the node's "current output" pointer (never mutates the log).
//
// The `updated_at` bump is NOT bookkeeping — it is how a restore becomes visible to
// anyone else (migration 0034). The pointer itself lives on `nodes`, but every live
// surface — the on-canvas ApprovalBadge, the senior's queue counts, the maker's inbox —
// subscribes to `node_versions` (D159/D179). Without touching the version row, a restore
// silently changed which status is current and no subscriber ever heard about it.
// Removing this write re-breaks TC-106/TC-107.
export async function setActiveVersion(
  nodeId: string,
  versionId: string,
): Promise<void> {
  const supabase = createServerSupabase();
  const { error } = await supabase
    .from("nodes")
    .update({ active_version_id: versionId })
    .eq("id", nodeId);
  if (error) throw error;

  // Best-effort: the pointer has already moved, so a failure here costs liveness (others
  // see the change on their next load), never correctness. Throwing would turn a
  // succeeded restore into a reported failure.
  await supabase
    .from("node_versions")
    .update({ updated_at: new Date().toISOString() })
    .eq("id", versionId);
}

// D18/D19: a manual edit folds into the ACTIVE version's output (no new row).
// D22: it updates ONLY `output` — never `generated_output` — so the model's raw
// attempt stays frozen and the generated -> shipped diff survives the edit.
// Throws if the node has no active version (nothing to edit yet).
export async function updateActiveVersionOutput(
  nodeId: string,
  output: unknown,
): Promise<void> {
  const supabase = createServerSupabase();
  const { data: node, error: nodeErr } = await supabase
    .from("nodes")
    .select("active_version_id")
    .eq("id", nodeId)
    .maybeSingle();
  if (nodeErr) throw nodeErr;
  const activeId = (node as { active_version_id: string | null } | null)
    ?.active_version_id;
  if (!activeId) throw new Error("Node has no active version to update.");
  const { error } = await supabase
    .from("node_versions")
    .update({ output })
    .eq("id", activeId);
  if (error) throw error;
}

// D28: fold a selection into a SPECIFIC (non-active) version row's output. The compose
// row is never the node's active version, so updateActiveVersionOutput can't reach it.
// Updates ONLY `output` — `generated_output` stays frozen (D22), preserving the
// proposed-ideas -> shipped-description diff for the eval flywheel.
export async function updateVersionOutput(versionId: string, output: unknown): Promise<void> {
  const supabase = createServerSupabase();
  const { error } = await supabase
    .from("node_versions")
    .update({ output })
    .eq("id", versionId);
  if (error) throw error;
}

// D375 - lip sync fills a stage of an existing Dubbing version: its output and its record
// change together. `generated_output` stays frozen (D22).
export async function updateVersionOutputAndInputs(
  versionId: string,
  output: unknown,
  inputsUsed: Record<string, unknown>,
): Promise<void> {
  const supabase = createServerSupabase();
  const { error } = await supabase
    .from("node_versions")
    .update({ output, inputs_used: inputsUsed })
    .eq("id", versionId);
  if (error) throw error;
}

export async function listVersions(nodeId: string): Promise<NodeVersionRow[]> {
  const supabase = createServerSupabase();
  const { data, error } = await supabase
    .from("node_versions")
    .select("*")
    .eq("node_id", nodeId)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data ?? []) as NodeVersionRow[];
}

/** The finished clips of these reels, oldest first, in one query (D702). A clip that failed is not a version. */
export async function listReelVersions(reelIds: string[]): Promise<ReelVersionRow[]> {
  if (reelIds.length === 0) return [];
  const { data, error } = await createServerSupabase()
    .from("node_versions")
    .select("id, reel_id, inputs_used, params_used, model_used, output, created_at")
    .in("reel_id", reelIds)
    .is("error", null)
    .order("created_at", { ascending: true });
  if (error) throw error;
  return (data ?? []) as ReelVersionRow[];
}

// Fetch a single version row by id — used by the image-edit route to resolve the base
// image (output) and carry forward its promptVersionId breadcrumb (spec §5).
export async function getVersionById(versionId: string): Promise<NodeVersionRow | null> {
  const supabase = createServerSupabase();
  const { data, error } = await supabase
    .from("node_versions")
    .select("*")
    .eq("id", versionId)
    .maybeSingle();
  if (error) throw error;
  return (data as NodeVersionRow | null) ?? null;
}

/**
 * D619/D620 — each generated picture's instructions, oldest first, up to the version shown: what it
 * was made from, then each edit. One query for all the pictures of a write. A Composite keeps the
 * operator's instruction in `inputs_used` (its `params_used` holds only sizes); only that one field is
 * read there, never the composed prompt or the picture list beside it. Keyed by node id.
 */
export async function listPictureInstructions(
  pictures: Array<{ nodeId: string; versionId: string }>,
): Promise<Map<string, string[]>> {
  const out = new Map<string, string[]>();
  const nodeIds = [...new Set(pictures.map((p) => p.nodeId))];
  if (nodeIds.length === 0) return out;
  const supabase = createServerSupabase();
  const { data, error } = await supabase
    .from("node_versions")
    .select("id, node_id, created_at, p_instruction:params_used->>instruction, p_prompt:params_used->>prompt, i_instruction:inputs_used->>instruction")
    .in("node_id", nodeIds)
    .is("error", null)
    .order("created_at", { ascending: true });
  if (error) throw error;
  type Row = { id: string; node_id: string; created_at: string; p_instruction: string | null; p_prompt: string | null; i_instruction: string | null };
  const rows = (data ?? []) as Row[];
  for (const p of pictures) {
    const own = rows.filter((r) => r.node_id === p.nodeId);
    const shown = own.find((r) => r.id === p.versionId);
    // A version restored from earlier must not carry edits made after it.
    const upTo = shown ? own.filter((r) => r.created_at <= shown.created_at) : own;
    const steps = upTo
      .map((r) => [r.p_instruction, r.p_prompt, r.i_instruction].find((v) => typeof v === "string" && v.trim()))
      .filter((v): v is string => typeof v === "string");
    if (steps.length) out.set(p.nodeId, steps);
  }
  return out;
}
