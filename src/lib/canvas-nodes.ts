// Pure node types + mappers. Uses ONLY `import type` from React Flow, so this
// file is safe to import from Server Components (no React Flow runtime pulled in).
import type { Node } from "@xyflow/react";
import type { LocationNodeData, ProductNodeData } from "@/lib/scripts/asset-nodes";
import type { ScriptCanvasAssets } from "@/lib/scripts/asset-canvas";
import type { NodeRow } from "@/lib/db/types";
import type { KBSliceKey } from "@/lib/kb/parse-context";
import type { SignalMode } from "@/lib/market/constants";
import type { ReelScript, VoLine } from "@/lib/nodes/reel-script";
import type { VideoControls } from "@/lib/nodes/video-controls";
import type { VideoProvider } from "@/prompts/video-prompt-generate";
import type { EditIntent } from "@/lib/image-gen/edit-prompt";
import type { PostFormat, PostLayer } from "@/lib/post/types";
import type { MultishotCut } from "@/lib/nodes/multishot-cuts";
import type { GroupingVersion } from "@/lib/nodes/group-shots";
import type { SceneBeatCache } from "@/lib/nodes/scene-beats";
import type { DubLanguage, DubPace, DubStyle, DubVoiceChoice } from "@/lib/dubbing/types";
import type { VoiceChangeSettings } from "@/lib/elevenlabs/voice-settings";
import type { VideoEditNodeState } from "@/lib/video-edit/record";
import type { ScriptStoryboard } from "@/lib/scripts/storyboard";

export type ScriptNodeData = {
  title?: string;
  source?: string; // raw script text (pasted or uploaded .md/.txt)
  parsed?: unknown; // active parsed output — DISPLAY ONLY, hydrated from the active version (D19); never persisted
  kbSlices?: KBSliceKey[]; // KB slices injected into parse context; undefined = DEFAULT_PARSE_SLICES
  /**
   * D227 — per-generation mode OVERRIDES, keyed by `generationKey(shotIndexes)`.
   * An absent key means the default, which `groupingVersion` decides (`defaultMultishotFor`).
   * Only deviations are stored, so a re-parse that reshapes the groups drops them harmlessly.
   */
  groupModes?: Record<string, boolean>;
  /**
   * D257 — which grouping rules produced this node's generations. Absent = 1 (10s ceiling, a 2+
   * shot group defaults to multishot). Written by the parse and never backfilled: absence IS the
   * migration, so no canvas reshapes under its operator and a re-parse adopts the current rules.
   */
  groupingVersion?: GroupingVersion;
  /**
   * D286 — re-split results for scenes edited since the parse, keyed by `sceneFingerprint`.
   * Kept here, not in `parsed` (the active version's output, D19): writing that would reseed the
   * focus view's unsaved draft. Pruned to the current rows on every write.
   */
  sceneBeats?: SceneBeatCache;
  signalIds?: string[]; // market signals flavouring the parse (D204); undefined = none
  signalMode?: SignalMode; // tint | rewrite; undefined = "tint"
  /**
   * D381 — the approved storyboard this script arrived with, frozen when it was added: what Fan
   * out wires into each new shot (by the row's name) and what the gallery's Storyboard group
   * shows. Absent = it came with none. Saved with the node (only `parsed` is display-only).
   */
  storyboard?: ScriptStoryboard;
  /**
   * D450 — the script's products, locations and each shot's picks, frozen when it was added (as the
   * storyboard is): what Fan out turns into Product and Location nodes. Absent = it had none.
   */
  assets?: ScriptCanvasAssets;
  /**
   * D687 — the saved script this node came from, so the canvas can read who is in each shot. Older
   * nodes have it only inside `assets` or `storyboard`, when they came with either.
   */
  scriptId?: string;
};

/** D298 — an avatar on the canvas. Only the id: the avatar is read live, so a name, face or
 *  voice changed in the Avatar Studio reaches every canvas without re-dropping. */
export type AvatarNodeData = {
  // D384 — the card's media size, measured on load and saved once so reloads don't jump.
  mediaWidth?: number;
  mediaHeight?: number;
  avatarId: string;
};

export type KBNodeData = {
  clientId: string;
  clientSlug: string;
  kbVersionId: string | null;
  brandName: string | null;
  fillRate: number | null;
  extractedAt: string | null;
};

export type FileNodeData = {
  // D384 — the card's media size, measured on load and saved once so reloads don't jump.
  mediaWidth?: number;
  mediaHeight?: number;
  title?: string;
  filename?: string;             // original filename shown in the focus view
  fileExt?: string;              // "txt" | "png" | "jpg" | "jpeg" | "webp" | "pdf" | "docx"
  fileKind?: "text" | "image" | "document";
  fileUrl?: string;              // public Supabase Storage URL (images + documents)
  rawText?: string;              // file content stored inline (text files only)
  useLlm?: boolean;
  llmPrompt?: string;
  processedOutput?: string;
  fileSizeBytes?: number;
  imageWidth?: number;
  imageHeight?: number;
  // Drive provenance — set when file originated from Google Drive
  driveFileId?: string;
  driveFileName?: string;
  driveMimeType?: string;
  // Transient upload state — true while a Drive import is streaming to GCS.
  uploading?: boolean;
  uploadError?: string;
};

export type TextNodeData = {
  text?: string; // free-text context; this node's "output" (no version log, D19)
};

export type DrawNodeData = {
  // D384 — the card's media size, measured on load and saved once so reloads don't jump.
  mediaWidth?: number;
  mediaHeight?: number;
  title?: string;
  fileUrl?: string; // flattened sketch PNG — the image handed downstream (reuses File field)
  fileKind?: "image"; // always "image" when present
  filename?: string; // e.g. "sketch-1718539200000.png"
  instructions?: string; // composition instructions — the text handed downstream (D19, like Text)
  fileSizeBytes?: number;
  imageWidth?: number;
  imageHeight?: number;
};

export type PromptNodeData = {
  title?: string;
  instruction?: string; // operator instruction
  parsed?: unknown; // active output (generated prompt text) — DISPLAY ONLY, hydrated from the active version (D19)
  kbSlices?: KBSliceKey[]; // ambient KB slices injected into the compiled prompt
  /** D299 — the operator's "In this shot" choice for the script's presenter. Absent = default. */
  presenter?: { inShot: boolean };
};

export type ImageGenNodeData = {
  // D384 — the card's media size, measured on load and saved once so reloads don't jump.
  mediaWidth?: number;
  mediaHeight?: number;
  title?: string;
  modelId?: string;                   // e.g. "openai:gpt-image-2" — saved on node
  /** D567 — the retired model this node was moved off when it opened; cleared once a model is picked. */
  retiredModelId?: string;
  params?: Record<string, unknown>;   // last-used param values for selected model
  parsed?: unknown;                   // D19: active version output (image URL, display only — never persisted)
  editInstruction?: string;           // current edit instruction (the delta), persisted; snapshotted per attempt
  editIntent?: EditIntent;            // selected edit action (remove/replace/add/modify/freeform)
  editReferenceNodeIds?: string[];    // D37: connected node ids marked as references for the edit
  baseReferenceNodeId?: string;       // D39: connected image node pinned as the edit base (else first-connected)
};

/** D312 — a shot's picture made in one step: wired references in, an instruction typed here,
 *  one image out. The instruction stores references as `@[Label](nodeId)` chips (D272). */
export type CompositeNodeData = {
  // D384 — the card's media size, measured on load and saved once so reloads don't jump.
  mediaWidth?: number;
  mediaHeight?: number;
  title?: string;
  instruction?: string;
  /** Seedream by default; locked to SEEDANCE_FACE_MODEL_ID while an avatar is wired. */
  modelId?: string;
  /** D567 — the retired model this node was moved off when it opened; cleared once a model is picked. */
  retiredModelId?: string;
  params?: Record<string, unknown>;
  parsed?: unknown; // D19: active version output (image URL) — display only, never persisted
  /** D454 — on a storyboard Composite (Fan out's): the shot it draws, and the approved sketch. */
  storyboardPanel?: string;
  storyboardSketchUrl?: string;
};

export type VideoPromptNodeData = {
  title?: string;
  instruction?: string;         // operator steer ("emphasize the pour; let steam rise")
  controls?: VideoControls;     // camera move + motion speed (D24)
  kbSlices?: KBSliceKey[];      // ambient brand tone, like the Prompt node
  targetProvider?: VideoProvider; // D77: text-camera (veo/sora) vs external-camera (kling)
  parsed?: unknown;             // D19: active version output (motion prompt text) — display only
  /** D299 — the operator's "In this shot" choice for the script's presenter. Absent = default. */
  presenter?: { inShot: boolean };
};

export type VideoGenNodeData = {
  // D384 — the card's media size, measured on load and saved once so reloads don't jump.
  mediaWidth?: number;
  mediaHeight?: number;
  title?: string;
  modelId?: string;
  /** D567 — the retired model this node was moved off when it opened; cleared once a model is picked. */
  retiredModelId?: string;
  params?: Record<string, unknown>;
  imageRoles?: Record<string, "start_frame" | "end_frame" | "reference">;
  parsed?: unknown; // D19: active version output (video URL, display only — never persisted)
  /** D284 — the Change voice workspace's last choice (voice + settings). */
  voiceChange?: { voiceId: string | null; settings: VoiceChangeSettings };
  /** D483 — the Edit panel's last instruction, references and resolution. */
  videoEdit?: VideoEditNodeState;
};

export type ShotNodeData = {
  // The parent reel script narrowed to the shots THIS node covers — one for a single shot, several
  // for a multishot group (D214). Carries the full metadata (objective, on-screen text, voiceover,
  // caption…) so downstream prompts keep the whole creative context, not just the shot line.
  // Editable; this node's output (D19/D20) — rendered via renderScriptAsText.
  script?: ReelScript;
  order?: number; // 1-based position in the script (display + Stage 5 assembly)
  shot_type?: string; // e.g. "Wide Shot", "Close-Up" — user-selected or keyword-derived
  seededFrom?: {
    scriptNodeId: string;
    shotIndexes: number[]; // every shot this node covers, in order
    scriptTitle?: string; // for the provenance label without a lookup
  };
};

export type MultishotNodeData = {
  /**
   * The envelope ONLY — objective, on-screen text, voiceover, caption, execution notes.
   * `visual_script.shots` is NOT stored here: `cuts` is the sole shot list. Two copies of
   * the same list is exactly the drift the separate node type exists to prevent.
   */
  script?: ReelScript;
  order?: number;
  /** There is no Total control (operator request 2026-09-03, multishot-cuts.ts's header) —
   *  `totalSeconds` is just the stored mirror of the ladder's own length, `totalOf(cuts)`. Every
   *  writer of `cuts` MUST write this in the same `updateNodeData` call, so the two never drift;
   *  there is no code path that sets one without the other.
   *
   *  A MIRROR, NOT A CORRECTION — it is deliberately NOT clamped into the model's window. It was
   *  `clampTotal(totalOf(cuts))` until D236/D237, which rounded a 2s ladder up to 3 and so
   *  displayed a too-short ladder as legal while `checkLadder` called it illegal. A ladder outside
   *  the target model's window keeps its real length here and the violation is STATED by
   *  `checkLadder` (multishot-models.ts), never silently corrected. */
  totalSeconds?: number;
  /** The cut ladder. `totalOf(cuts)` and `totalSeconds` are kept equal by construction — see
   *  multishot-cuts.ts's header for the full model. */
  cuts?: MultishotCut[];
  /**
   * D286 — VO lines that play over the WHOLE ladder, not one cut: a scene's lines the script did
   * not tie to a single beat. Rendered once in the prompt header (renderPlan). Absent or [] = none.
   * Cuts keep their own `voiceover` for tied lines (D267).
   */
  sequenceVoiceover?: VoLine[];
  /**
   * D236 — which multishot model this ladder is built for. A video-gen client model id.
   *
   * Absent reads as `DEFAULT_MULTISHOT_MODEL` (Gemini Omni), which is what every node that
   * predates this field already is — so there is no migration and nothing is backfilled.
   *
   * It lives HERE, upstream of the prompt and of Video Gen, because the cut ladder needs its
   * ceiling while it is being built. Video Gen inherits it (D239) rather than offering its own
   * choice: by then the plan's beats already carry one model's reference tokens.
   */
  targetModel?: string;
  seededFrom?: { scriptNodeId: string; shotIndexes: number[]; scriptTitle?: string };
  // No `shot_type`: framing is decided per cut by the prompt writer, which carries the
  // shot-size, 30-degree and screen-direction rules. One stored framing would describe at
  // most one cut and fight the rest.
};

/**
 * The Multishot Prompt node (D231). Sibling of VideoPromptNodeData, deliberately not a superset.
 *
 * No `controls` — camera move and motion energy describe ONE continuous take.
 * No `targetProvider` — the model is chosen ONCE, upstream on the Multishot node
 * (`MultishotNodeData.targetModel`, D236), and this node reads it from there. A second copy here
 * is a second thing to keep in agreement with the ladder it was built for.
 */
export type MultishotPromptNodeData = {
  title?: string;
  /**
   * Per-cut operator steer, keyed by MultishotCut.id. References are @-mentions inside these
   * strings; there is no separate ref field.
   */
  cutInstructions?: Record<string, string>;
  /** Whole-sequence steer, applied to every cut. */
  instruction?: string;
  kbSlices?: KBSliceKey[];
  /** D19: the active version's output — always a MultishotPlan, never a string. */
  parsed?: unknown;
  /** D299 — the operator's "In this shot" choice for the script's presenter. Absent = default. */
  presenter?: { inShot: boolean };
};

export type PostNodeData = {
  title?: string;
  format?: PostFormat;
  templateId?: string;         // which starter template seeded this scene, for "Change template"
  layers?: PostLayer[];        // ordered back -> front — authored content, no version log (D19-style)
  // Durable record of every connected node whose image has EVER been auto-placed. The
  // auto-place effect only fires for ids NOT in here, so deleting an auto-placed layer
  // sticks — across re-renders, remounts and reloads — instead of being re-added.
  autoPlacedNodeIds?: string[];
  fileUrl?: string;            // flattened PNG — this node's output
  filename?: string;
  imageWidth?: number;
  imageHeight?: number;
  fileSizeBytes?: number;
  renderedAt?: string;         // set on export; compared against layersUpdatedAt (D126)
  // Set whenever the design changes. Compared against renderedAt to tell "Exported" from
  // "Edited since export" on the node card. Absent on every node saved before this existed —
  // readers must treat a missing value as current, never stale, or every previously-exported
  // post would flag itself dirty on first load.
  layersUpdatedAt?: string;
  /**
   * A small JPEG data URL of the design, captured from the real Konva stage when the editor
   * closes (D136). The node card shows it whenever there is no fresh exported PNG, so a draft
   * looks like the post you just made instead of like an approximation of it.
   *
   * Absent on every node saved before this existed, and on any post not opened since — the
   * card falls back to the DOM layers preview, so a missing value is normal, not an error.
   */
  thumbnail?: string;
};

// D309: an uploaded cut shared with the client by link. The video, token and comments
// live in canvas_reviews / canvas_review_comments — only the title is node data.
export type ClientReviewNodeData = { title?: string; mediaWidth?: number; mediaHeight?: number };

// D374 — dubs its one connected Video Gen take. `language` is the select's last value; each
// version records its own. `parsed` is the active version's DubbingOutput (display only, D19).
// `style` is the last translation style picked (DUB_STYLES); each version records its own.
// `voice` / `pace` (D379): the last Advanced picks; absent voice = the presenter's own.
export type DubbingNodeData = { title?: string; language?: DubLanguage; style?: DubStyle; voice?: DubVoiceChoice; pace?: DubPace; parsed?: unknown; mediaWidth?: number; mediaHeight?: number };

// D388 — the Rough Cut Editor: assembles its connected clips into a reel on its own page
// (…/edit). Its edit lives in editor_edits (D391), never in node data; only the title is here.
export type EditorNodeData = { title?: string };

export type AppNode =
  | Node<ScriptNodeData, "script">
  | Node<KBNodeData, "kb">
  | Node<AvatarNodeData, "avatar">
  | Node<ProductNodeData, "product">
  | Node<LocationNodeData, "location">
  | Node<FileNodeData, "file">
  | Node<TextNodeData, "text">
  | Node<PromptNodeData, "prompt">
  | Node<ShotNodeData, "shot">
  | Node<MultishotNodeData, "multishot">
  | Node<MultishotPromptNodeData, "multishot-prompt">
  | Node<DrawNodeData, "draw">
  | Node<ImageGenNodeData, "image-gen">
  | Node<CompositeNodeData, "composite">
  | Node<VideoPromptNodeData, "video-prompt">
  | Node<VideoGenNodeData, "video-gen">
  | Node<PostNodeData, "post">
  | Node<ClientReviewNodeData, "client-review">
  | Node<DubbingNodeData, "dubbing">
  | Node<EditorNodeData, "editor">;

// PRD §10 — which source node types may connect to which target node types.
// The Video Prompt node (D24) sits between Image Gen and Video Gen: the still feeds it as a
// vision reference (image-gen → video-prompt), and it outputs a motion prompt
// (video-prompt → video-gen). video-generate/route.ts reads its text prompt ONLY from a
// connected video-prompt node — an (Image) Prompt node connected straight to Video Gen is
// never read, so `prompt` is deliberately absent from video-gen's source list here.
export const VALID_CONNECTIONS: Record<string, readonly string[]> = {
  kb:                 ["script"],
  // D298 — an avatar presents a script, and nothing else. Its face and voice reach the shots
  // through that script (part 2, D299), not through edges of their own.
  // D312 — and is placed into a composite: the wire says "this picture contains this person".
  // D436 — otherwise an avatar is a set of images (its front, and its sheet when current), wired
  // wherever a picture can go into a generation: a prompt node or a gen node directly. Every
  // reader expands it to those images (withAvatarImages), exactly as the presenter's.
  avatar:             ["script", "composite", "prompt", "image-gen", "video-prompt", "multishot-prompt", "video-gen"],
  // D450 — a script's product or location: a set of pictures, wired by Fan out into each Shot or
  // Multishot that uses it (where, unlike any other image there, its pictures ARE read: one hop on,
  // by the prompt node and the gen node). Like an avatar it may also go straight into a prompt, a
  // gen node or a composite.
  product:            ["shot", "multishot", "prompt", "image-gen", "video-prompt", "multishot-prompt", "video-gen", "composite"],
  location:           ["shot", "multishot", "prompt", "image-gen", "video-prompt", "multishot-prompt", "video-gen", "composite"],
  // D320 — a script, shot or multishot also feeds a composite as CONTEXT: which moment of the
  // video the picture is a still for. It adds no image; the composite's prompt reads its shots.
  script:             ["prompt", "composite"],
  shot:               ["prompt", "video-prompt", "composite"],
  // The multishot lane skips the still entirely: a start frame fixes ONE composition and
  // this node is a sequence of several. A composite made for one of its shots is the exception.
  multishot:          ["multishot-prompt", "composite"],
  // D383 — an image may sit on a Multishot (its storyboard panel, or any picture) to be SEEN there.
  // Nothing reads it: the multishot prompt resolves only its own direct upstream, so an image must
  // still be wired to the prompt to reach the writer or the video.
  file:               ["prompt", "image-gen", "video-prompt", "multishot-prompt", "video-gen", "shot", "multishot", "post", "composite"],
  draw:               ["prompt", "image-gen", "video-prompt", "multishot-prompt", "video-gen", "shot", "multishot", "post", "composite"],
  text:               ["prompt", "video-prompt", "multishot-prompt"],
  prompt:             ["prompt", "image-gen"],
  "image-gen":        ["prompt", "video-gen", "video-prompt", "multishot-prompt", "shot", "multishot", "post", "composite"],
  // D312 — a composite is a reference image: Image Gen's outputs, plus another composite (a
  // location sheet made first becomes the background of an avatar composite).
  composite:          ["prompt", "video-gen", "video-prompt", "multishot-prompt", "shot", "multishot", "post", "composite"],
  "video-prompt":     ["video-gen"],
  "multishot-prompt": ["video-gen"],
  // D388 — a clip, or its dub, feeds the Rough Cut Editor. Dubbing's first output is the Editor.
  "video-gen":        ["dubbing", "editor"],
  "dubbing":          ["editor"],
  "editor":           [],
  "post":             [],
  "client-review":    [],
} as const;

// The single ordered connection check: may a `sourceType` node feed a `targetType` node?
// One helper, several call sites (manual drag, drag affordance, copilot connect, focus-view +).
// Ordered on purpose — connection direction is meaningful; there is no symmetric variant.
export function canConnect(sourceType: string, targetType: string): boolean {
  return (VALID_CONNECTIONS[sourceType] ?? []).includes(targetType);
}

// Nodes that are never duplicated: the KB anchors the canvas, and there is one Editor (D388) and
// one Client review node (D495) per canvas. One check for the context menu, Ctrl+D and both
// duplicate routes.
const NOT_DUPLICABLE = new Set(["kb", "editor", "client-review"]);
export function canDuplicateNode(type: string | undefined): boolean {
  return !NOT_DUPLICABLE.has(type ?? "");
}

// D374 — targets that take a fixed number of inputs. One place, checked wherever a wire is made
// (manual drag, the + picker, the copilot).
export const MAX_INCOMING: Record<string, number> = { dubbing: 1 };

export function canAcceptIncoming(targetType: string, currentIncoming: number): boolean {
  const max = MAX_INCOMING[targetType];
  return max === undefined || currentIncoming < max;
}

// A node row joined with its active version's output (canvas-load shape).
// `active` is the to-one embed of node_versions via nodes.active_version_id.
export type NodeWithActive = NodeRow & {
  active: {
    output: unknown;
    // D29: the active version's approval flag, surfaced for the on-canvas badge.
    approval_status?: "pending" | "approved" | "changes_requested";
  } | null;
};

// DB row → React Flow node (used on canvas load, server-side).
// `data.parsed` is DERIVED from the active version's output (D19): it is hydrated
// here for display only and is never read from / written to the persisted row.
export function nodeRowToFlow(row: NodeWithActive): AppNode {
  // "brief" was renamed to "script" — migrate old rows on read so they render correctly.
  const type = row.type === "brief" ? "script" : row.type;
  // Strip any stale persisted `parsed`; output is the single source of truth now.
  const own = { ...((row.data ?? {}) as Record<string, unknown>) };
  delete own.parsed;
  const output = row.active?.output;
  // D29: carry the active version's approval status (display-only, like parsed).
  const approvalStatus = row.active?.approval_status;
  const data = {
    ...own,
    ...(output != null ? { parsed: output } : {}),
    ...(approvalStatus ? { approvalStatus } : {}),
  };
  return {
    id: row.id,
    type: type as AppNode["type"],
    position: row.position,
    data: data as AppNode["data"],
    // KB nodes are canvas anchors — protect them from accidental keyboard deletion.
    ...(type === "kb" && { deletable: false }),
  } as AppNode;
}

// React Flow node → the columns we persist (used on autosave, client-side).
// `parsed` and `approvalStatus` are derived from the active version (D19/D29) — the
// focus view writes approvalStatus into the store to refresh the on-canvas badge, but
// neither is ever written back to the DB row.
export function flowToPersisted(n: AppNode) {
  const data = { ...(n.data as Record<string, unknown>) };
  delete data.parsed;
  delete data.approvalStatus;
  return {
    id: n.id,
    type: n.type as string,
    position: n.position,
    data,
  };
}
