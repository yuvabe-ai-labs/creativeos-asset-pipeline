// TypeScript shapes for our Supabase rows. snake_case = the actual DB columns.
// (Later we can auto-generate these with `supabase gen types`; hand-written is fine now.)
import type { BrandImageSource } from "@/lib/asset-import/constants";

export type ClientRow = {
  id: string;
  slug: string;
  name: string;
  logo_url: string | null;
  website_url: string | null;
  kb_status: "pending" | "in_review" | "ready";
  market_status: "pending" | "approved"; // a person approves market research; scripts open on "approved"
  active_kb_version_id: string | null;
  created_at: string;
  updated_at: string;
  archived_at: string | null; // null = active; ISO timestamp = archived
  drive_root_folder_id: string | null;
  org_id: string; // tenant boundary (D42), added in migration 0013
};

/** A client as the people screens show it: named, linked (slug) and marked (logo or initials). */
export type ClientBrief = Pick<ClientRow, "id" | "name" | "slug" | "logo_url">;

export type ClientBrandImageRow = {
  id: string;
  client_id: string;
  filename: string;
  file_ext: string;
  storage_url: string;
  size_bytes: number | null;
  created_at: string;
  /** Where it came from (D303). Only `upload` rows feed the KB analysis. */
  source: BrandImageSource;
  media_type: "image" | "video";
  thumbnail_url: string | null;
  source_url: string | null;
  posted_at: string | null;
  source_ref: string | null;
  /** coalesce(posted_at, created_at) — the imported-assets page order (generated column). */
  sort_at: string;
  /** Pixel size, recorded at import (0046); null for uploads and older imports. */
  width: number | null;
  height: number | null;
};

export type ClientKBDocumentRow = {
  id: string;
  client_id: string;
  filename: string;
  file_ext: string;
  storage_url: string;
  size_bytes: number | null;
  created_at: string;
};

export type ClientKBVersionRow = {
  id: string;
  client_id: string;
  output: Record<string, unknown>;
  model_used: string;
  doc_ids_used: string[];
  fill_rate: number | null;
  note: string | null;
  created_at: string;
};

export type CanvasRow = {
  id: string;
  client_id: string;
  org_id: string; // RLS backstop (D78), added in migration 0014
  slug: string;
  name: string;
  viewport: { x: number; y: number; zoom: number };
  created_at: string;
  updated_at: string;
  /** D372 — the approved script this canvas was created from (one canvas per script). */
  source_script_id: string | null;
  // D33 pessimistic lock — null when no one holds it.
  editing_session_id: string | null;
  editing_name: string | null;
  editing_heartbeat_at: string | null;
};

export type NodeRow = {
  id: string;
  canvas_id: string;
  type: string;
  position: { x: number; y: number };
  data: Record<string, unknown>;
  active_version_id: string | null;
  created_at: string;
  updated_at: string;
};

export type NodeVersionRow = {
  id: string;
  // `string` on this type: every canvas read returns canvas rows. A version owned by a reel has a
  // null node_id and a reel_id (migration 0128); those are read only through ReelVersionRow.
  node_id: string;
  reel_id: string | null;
  // RLS backstop + the realtime postgres_changes filter column (added in migration 0030).
  org_id: string | null;
  inputs_used: Record<string, unknown>;
  params_used: Record<string, unknown>;
  model_used: string | null;
  output: unknown;
  // Frozen at generation, never mutated by edits (D22). The immutable record of the
  // model's raw attempt; `output` is the editable working copy that may diverge from it.
  generated_output: unknown;
  error: string | null;
  decision: string | null;
  note: string | null;
  operator: string | null;
  // R11.1: the maker as a real user reference. `operator` above is the legacy free-text
  // column, kept only so pre-migration rows still read (R11.4).
  operator_user_id: string | null;
  // D29 maker-checker approval flag (distinct from `decision`, the D22 quality signal).
  approval_status: "pending" | "approved" | "changes_requested";
  approved_by: string | null;
  // R11.2: the reviewer as a real user reference. `approved_by` above is never written
  // again (D167).
  approved_by_user_id: string | null;
  approved_at: string | null;
  // D170: set once, when the maker's own focus view has shown them an approved active
  // version. Null until then; backfilled to approved_at for pre-existing rows (D172).
  approved_seen_at: string | null;
  created_at: string;
};

/** D560 - types of record-only rows: provider calls that charge no credits. */
export type RecordOnlyType =
  | "script" | "kb" | "image_analysis" | "avatar_brief" | "copilot"
  | "compose" | "parse" | "split_scene" | "file_extract" | "scrape"
  // D744 — a reel clip's prompt, rewritten in Seedance's own form.
  | "clip_prompt";

/** A reel's finished clip (migration 0128): a row of the versions table owned by a reel. */
/** What the board and the Reels list read of a finish: never the heard words or the run's token. */
export type ReelFinishListRow = Pick<ReelFinishRow, "reel_id" | "version_id" | "status" | "steps" | "output" | "error" | "faults" | "notes" | "trimmed" | "made_with" | "updated_at">
  /** Of the kept transitions, only what says whether they were chosen (D740): the first cut, and the first cut's ranking. */
  & { first_cut?: unknown; first_ranked?: unknown };

/** A reel's clip, finished (migration 0130): one row per clip version. `words` null is "not listened
 *  to yet", [] is a clip with no voice. Read on the server only. */
export type ReelFinishRow = {
  id: string;
  org_id: string;
  reel_id: string;
  version_id: string;
  status: "working" | "done" | "failed";
  steps: unknown;
  words: unknown;
  output: string | null;
  error: string | null;
  /** What the captions say that the script does not, and what is only noted (migration 0131). */
  faults: unknown;
  notes: unknown;
  /** A person approved taking those words out: this finish is made without them. */
  trimmed: boolean;
  /** The settings the finished file was made with (migration 0132), and under `end` what its end card was
   *  made with (D742). Null: made before caption styles. */
  made_with: unknown;
  /** The clip's caption words ranked for stress, as word indexes. Null: not ranked yet. */
  stressed: unknown;
  /** Where the clip cuts and where the product, its label and faces are (migration 0133). Null: not looked at. */
  look: unknown;
  /** The clip's cuts and a model's ranking of transitions for them (migration 0134). Null: the cuts are not measured. */
  transitions: unknown;
  run_token: string;
  created_at: string;
  updated_at: string;
};

export type ReelVersionRow = Pick<NodeVersionRow, "id" | "inputs_used" | "params_used" | "model_used" | "output" | "created_at"> & { reel_id: string };

export type GenerationRow = {
  id: string;
  // Null for a generation owned by an avatar (migration 0042). Exactly one of node_id /
  // avatar_id is set on every row written since; older rows always have node_id.
  node_id: string | null;
  avatar_id: string | null;
  // D338 — set for a storyboard panel (migration 0053). Optional so older literals still type.
  script_id?: string | null;
  // D711 — set for a reel's sketch or clip (migrations 0127, 0128). Optional so older literals still type.
  reel_id?: string | null;
  org_id: string; // RLS backstop (D78), added in migration 0014
  client_id: string | null; // forward-looking, added in 0016 — nullable, not backfilled
  type: "image" | "video" | "prompt" | "voice" | "dub" | "lipsync" | "transcribe" | "edit" | RecordOnlyType;
  status: "running" | "succeeded" | "failed";
  provider_job_id: string | null;
  model_used: string | null;
  params_snapshot: Record<string, unknown> | null;
  inputs_snapshot: Record<string, unknown> | null;
  output_snapshot: string | null; // forward-looking, added in 0016
  tokens_used: Record<string, unknown> | null;
  cost_usd: number | null;
  credits_charged: number | null;
  // D557 — the ai_model_prices row the run was reserved and is charged with (migration 0076).
  model_price_id?: string | null;
  // D560 — a provider call a free feature made, kept for what it cost us; never a job (migration 0081).
  record_only: boolean;
  version_id: string | null;
  user_id: string | null;
  error: string | null;
  meta: Record<string, unknown> | null;
  created_at: string;
  updated_at: string;
};

/** A reel's video run, as read for its clip state. */
export type ReelVideoRun = Pick<GenerationRow, "id" | "status" | "error" | "model_used" | "params_snapshot" | "inputs_snapshot" | "version_id" | "created_at"> & { reel_id: string };

export type ClientKBJobStatus =
  | "queued"
  | "researching"
  | "extracting"
  | "finalizing"
  | "succeeded"
  | "failed";

export type ClientKBJobRow = {
  id: string;
  client_id: string;
  org_id: string; // RLS backstop (D78), added in migration 0014
  status: ClientKBJobStatus;
  phase_message: string | null;
  website_url: string | null;
  doc_ids_used: string[];
  trigger_run_id: string | null;
  version_id: string | null;
  error: string | null;
  created_at: string;
  updated_at: string;
};
