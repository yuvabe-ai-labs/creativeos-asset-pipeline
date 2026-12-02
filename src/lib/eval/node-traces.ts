import type { ModelRequestRecord } from "@/lib/nodes/model-request";

export type NodeAction = "prompt" | "image-gen" | "video-prompt" | "video-gen" | "script";
export type Modality = "text" | "image" | "video" | "structured";

export const GENERATED_TYPES: NodeAction[] = ["prompt", "image-gen", "video-prompt", "video-gen", "script"];

// Which modality a node type's OUTPUT is.
const OUTPUT_KIND: Record<NodeAction, Modality> = {
  prompt: "text", "video-prompt": "text", script: "structured",
  "image-gen": "image", "video-gen": "video",
};

// What a video / image run sent its provider, frozen at generate time. These nodes
// write no `request` envelope; their inputs_used carries the resolved prompt and image
// roles instead (video-generate / image-generate routes).
export type SentToModel = {
  prompt?: string;
  promptVersionId?: string;
  startFrame?: string;
  endFrame?: string;
  baseImage?: string;
  references: string[];
  settings: Record<string, unknown>;
};

export type TraceVersion = {
  versionId: string;
  createdAt: string;
  // `live` = this version saved no input of its own, so the upstream as it is NOW is shown.
  input: { text?: string; images?: string[]; live?: boolean };
  output: { kind: Modality; text?: string; urls?: string[] };
  request: ModelRequestRecord | null;
  instruction?: string;
  controls?: Record<string, unknown> | null;
  kbSlices?: string[];
  upstream?: { nodeId: string; versionId: string }[];
  promptVersion?: string;
  sent?: SentToModel;
  // False when the row saved nothing to compare — a diff must not call that a re-roll.
  captured?: boolean;
  decision: "pass" | "fail" | null;
  note: string | null;
};

export type NodeTrace = {
  nodeId: string;
  action: NodeAction;
  title: string;
  activeVersionId: string | null;
  versions: TraceVersion[]; // newest → oldest
};

// A node's live upstream input, resolved server-side (capture-independent) so panel
// A works for EVERY node type and version — used as the fallback when a version has
// no frozen shotText/request. Keyed by nodeId in `mapNodeTraces`.
export type ResolvedUpstream = { text: string; images: string[] };

export type TraceNodeRow = {
  id: string;
  type: string;
  data: Record<string, unknown> | null;
  active_version_id: string | null;
};
export type TraceVersionRow = {
  id: string;
  node_id: string;
  created_at: string;
  inputs_used: Record<string, unknown> | null;
  params_used: Record<string, unknown> | null;
  model_used?: string | null;
  generated_output: unknown;
  output: unknown;
  decision: unknown;
  note: unknown;
};

function str(v: unknown): string | undefined { return typeof v === "string" ? v : undefined; }
function strArr(v: unknown): string[] { return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []; }

// The faithful, frozen input for panel A. Eval-canvas traces store `shotText`;
// production traces don't, so fall back to the non-boilerplate blocks of the
// captured compiled request (the shot/upstream the model actually received).
const INPUT_BOILERPLATE = /^(Brand context:|Shot controls|Instruction:)/;
function deriveInputText(inp: Record<string, unknown>, request: ModelRequestRecord | null): string | undefined {
  const shot = str(inp.shotText);
  if (shot) return shot;
  const compiled = request?.compiledUser;
  if (typeof compiled !== "string") return undefined;
  const blocks = compiled
    .split("\n\n")
    .map((b) => b.trim())
    .filter((b) => b.length > 0 && !INPUT_BOILERPLATE.test(b));
  const text = blocks.join("\n\n").replace(/^Creating an image prompt for this specific shot:\s*/i, "");
  return text || undefined;
}

const MEDIA_ACTIONS: NodeAction[] = ["image-gen", "video-gen"];
// params_used also carries what the run measured afterwards; those are results, not settings.
const MEASURED_PARAMS = new Set(["modelId", "tokensUsed", "imageWidth", "imageHeight", "fileSizeBytes", "durationSeconds"]);

function toSent(row: TraceVersionRow, inp: Record<string, unknown>, params: Record<string, unknown>): SentToModel {
  const settings: Record<string, unknown> = {};
  const model = str(row.model_used) ?? str(params.modelId);
  if (model) settings.model = model;
  for (const [k, v] of Object.entries(params)) if (!MEASURED_PARAMS.has(k)) settings[k] = v;
  const refs = [inp.referenceUrls, inp.referenceImageUrls, inp.extraReferenceUrls].map(strArr).find((r) => r.length > 0) ?? [];
  return {
    prompt: str(inp.prompt) ?? str(inp.editPrompt),
    promptVersionId: str(inp.promptVersionId),
    startFrame: str(inp.startFrameUrl),
    endFrame: str(inp.endFrameUrl),
    baseImage: str(inp.baseImageUrl),
    references: refs,
    settings,
  };
}

function toVersion(action: NodeAction, row: TraceVersionRow, up?: ResolvedUpstream): TraceVersion {
  const inp = (row.inputs_used ?? {}) as Record<string, unknown>;
  const params = (row.params_used ?? {}) as Record<string, unknown>;
  const request = (inp.request ?? null) as ModelRequestRecord | null;
  const kind = OUTPUT_KIND[action];

  const text = str(row.generated_output) ?? str(row.output) ?? "";
  const output =
    kind === "text" || kind === "structured"
      ? { kind, text }
      : { kind, urls: str(row.output) ? [str(row.output)!] : [] };

  const sent = MEDIA_ACTIONS.includes(action) ? toSent(row, inp, params) : undefined;
  const sentImages = sent
    ? [sent.baseImage, sent.startFrame, sent.endFrame, ...sent.references].filter((u): u is string => !!u)
    : [];
  const frozenText = deriveInputText(inp, request) ?? sent?.prompt;
  const frozenImages = request?.attachments?.length ? request.attachments : sentImages;
  // Prefer what the version froze at generate time; only a version that froze nothing
  // falls back to the resolved live upstream, and says so (`live`).
  const input = frozenText || frozenImages.length
    ? { text: frozenText, images: frozenImages, ...(sent ? { live: false } : {}) }
    : { text: up?.text || undefined, images: up?.images ?? [], ...(sent ? { live: true } : {}) };
  return {
    versionId: row.id,
    createdAt: row.created_at,
    input,
    output,
    request,
    instruction: str(params.instruction),
    controls: (params.controls ?? null) as Record<string, unknown> | null,
    kbSlices: strArr(inp.kbSlices),
    upstream: Array.isArray(inp.upstream) ? (inp.upstream as { nodeId: string; versionId: string }[]) : [],
    promptVersion: str(params.promptVersion),
    sent,
    captured: Object.keys(inp).length > 0 || Object.keys(params).length > 0,
    decision: row.decision === "pass" || row.decision === "fail" ? row.decision : null,
    note: str(row.note) ?? null,
  };
}

export function mapNodeTraces(
  nodes: TraceNodeRow[],
  versions: TraceVersionRow[],
  upstreamByNode?: Map<string, ResolvedUpstream>,
): NodeTrace[] {
  const generated = nodes.filter((n) => (GENERATED_TYPES as string[]).includes(n.type));
  const byNode = new Map<string, TraceVersionRow[]>();
  for (const v of versions) {
    const list = byNode.get(v.node_id) ?? [];
    list.push(v);
    byNode.set(v.node_id, list);
  }

  const traces: NodeTrace[] = [];
  for (const n of generated) {
    const action = n.type as NodeAction;
    const rows = (byNode.get(n.id) ?? []).slice().sort((a, b) => b.created_at.localeCompare(a.created_at));
    if (rows.length === 0) continue;
    const up = upstreamByNode?.get(n.id);
    traces.push({
      nodeId: n.id,
      action,
      title: str(n.data?.evalKey) ?? str(n.data?.title) ?? n.id,
      activeVersionId: n.active_version_id,
      versions: rows.map((r) => toVersion(action, r, up)),
    });
  }
  return traces;
}
