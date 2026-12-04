"use client";

import { selectedInputPreview } from "@/lib/nodes/canvas-picture";
import { useState, useEffect, useMemo, useCallback } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  Clapperboard,
  Palette,
  PencilLine,
  BadgeCheck,
  ExternalLink,
  TriangleAlert,
} from "lucide-react";
import { toast } from "sonner";
import { EditableField } from "./editable-field";
import { CopilotTarget } from "@/components/journey/copilot-target";
import { useCopilotMark } from "@/components/canvas/copilot/use-copilot-mark";
import { MentionInstructionEditor } from "./mention-instruction-editor";
import { Button } from "@/components/ui/button";
import { FieldLabel } from "./field-label";
import { SliceToggles } from "./slice-toggles";
import { DEFAULT_MOTION_INSTRUCTION } from "@/lib/nodes/video-prompt";
import { creditRefusalMessage } from "@/lib/billing/refusal-copy";
import { GenerateFooter } from "./generate-footer";
import { useConnectedInputsKey } from "@/hooks/use-connected-inputs-key";
import { promptGenerateBlocker } from "@/lib/nodes/prompt-generate-blocker";
import { imageGenerateDisabled } from "@/lib/image-gen/generate-blocker";
import { useModelPrice, useVideoModels } from "@/hooks/queries/ai-models";
import { PROMPT_MODEL_ID, priceUnavailableReason } from "@/lib/ai-models/service-models";
import { promptFlatCredits } from "@/lib/ai-models/service-price";
import { isVisionAttachment, visionAttachmentsOf } from "@/lib/nodes/compose-message";
import type { KBSliceKey } from "@/lib/kb/parse-context";
import { CameraSelect } from "./camera-select";
import { SpeedSelect } from "./speed-select";
import { TargetProviderSelect } from "./target-provider-select";
import { DEFAULT_VIDEO_CONTROLS, type VideoControls } from "@/lib/nodes/video-controls";
import { useCanvasStore } from "@/components/canvas/canvas-store-provider";
import { findDescendantsOfType } from "@/lib/canvas/graph";
import { ReferenceImageStrip } from "./reference-image-strip";
import type { VideoProvider } from "@/prompts/video-prompt-generate";
import { type UpstreamNode, type ConnectedPreview } from "./connected-inputs-card";
import type { VersionSummary } from "./prompt-version-history";
import { InlineEvalBar } from "./inline-eval-bar";
import { ModelRequestPanel } from "./model-request-panel";
import { VersionOutputEmpty } from "./version-output-empty";
import { setVersionLabelAction } from "@/lib/actions/eval";
import { setVersionApprovalAction } from "@/lib/actions/approval";
import { useCanvasEditable } from "@/components/canvas/canvas-editable-context";
import { useFlushAutosave } from "@/components/canvas/autosave-flush-context";
import type { ApprovalStatus } from "@/lib/approval";
import { GeneratedPromptBody } from "./generated-prompt-body";
import { imageRefDialect, seedanceImageDialect, type TokenDialect } from "@/lib/nodes/prompt-token-dialect";
import { storedRefDialect, renderRefs, missingRefsMessage } from "@/lib/nodes/ref-binding";
import { ApprovalStatusBadge } from "@/components/review/approval-status-badge";
import { LeftSection } from "./focus-left-section";
import { PromptFocusShell, RESERVED_RAIL_KEYS } from "./prompt-focus-shell";
import { ActiveOnlyNotice } from "./active-only-notice";
import {
  useNodeVersions,
  useRefreshNodeVersions,
  useSetActiveNodeVersion,
  useSetActiveVersionOutput,
} from "@/hooks/queries/node-versions";
import type { NodeVersionsResponse } from "@/services/node-versions.service";
import { useMentionUpstream } from "@/hooks/use-mention-upstream";

// Only Omni and Seedance carry an inline reference handle in the model's own syntax (`<IMAGE_REF_N>`
// / `@Image N`) — Veo and Kling stay positional prose (buildCompositionBlock in video-prompt.ts), so
// they get no dialect and the field renders as plain text. Looked up by variant rather than a
// per-provider conditional so a future inline-handle model is a one-line addition here, not a new
// branch. Module-level: the map itself never changes, only which entry the memo below picks.
const REF_DIALECT_FOR_PROVIDER: Partial<Record<VideoProvider, (ids: string[]) => TokenDialect>> = {
  "gemini-omni": imageRefDialect,
  seedance: seedanceImageDialect,
};

type VideoPromptFocusViewProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  nodeId: string;
  title: string;
  instruction: string;
  output: string | null;
  slices: KBSliceKey[];
  controls: VideoControls | null;
  targetProvider: VideoProvider | null;
  upstream: UpstreamNode[];
  onPatch: (patch: Record<string, unknown>) => void;
  onSaveOutput: (output: string) => Promise<void>;
};

export function VideoPromptFocusView({
  open,
  onOpenChange,
  nodeId,
  title,
  instruction,
  output,
  slices,
  controls,
  targetProvider,
  upstream,
  onPatch,
  onSaveOutput,
}: VideoPromptFocusViewProps) {
  const videos = useVideoModels();
  // The @-mention list: the wired inputs plus the script's avatar while it is in this shot.
  const mentionUpstream = useMentionUpstream(nodeId, upstream);
  const params = useParams<{ id: string }>();
  const [draft, setDraft] = useState(output ?? "");
  // Local mirror of the instruction prop. The textarea is controlled by THIS, not
  // by the prop directly: the prop round-trips through zustand + React Flow's
  // internal node store, so binding the textarea straight to it re-renders the
  // input with a not-yet-synced value and the browser resets the caret to the end
  // on every keystroke. Local state updates synchronously, so the caret is kept.
  const [instructionDraft, setInstructionDraft] = useState(instruction);
  const [generating, setGenerating] = useState(false);
  const [lastError, setLastError] = useState<string | null>(null);
  const [preview, setPreview] = useState<{ ambient: string; connected: ConnectedPreview[] }>({
    ambient: "",
    connected: [],
  });
  const [seed, setSeed] = useState<{ open: boolean; output: string | null; nodeId: string }>({
    open,
    output,
    nodeId,
  });
  // This node's versions, from the shared cache: a reopen renders the cached list at once and
  // re-checks behind it. Versions don't depend on the node's edges, so unlike the preview
  // below they never wait for the autosave flush.
  const versionsQuery = useNodeVersions<VersionSummary>(nodeId, open);
  const refreshVersions = useRefreshNodeVersions<VersionSummary>(nodeId);
  const setActiveVersionOutput = useSetActiveVersionOutput(nodeId);
  const copilotMark = useCopilotMark(nodeId);
  const setActiveVersionId = useSetActiveNodeVersion(nodeId);
  const versions = useMemo(() => versionsQuery.data?.versions ?? [], [versionsQuery.data]);
  const activeVersionId = versionsQuery.data?.activeVersionId ?? null;
  // The versions the review fields below were last seeded from — see applyVersions.
  const [seededVersions, setSeededVersions] = useState<
    NodeVersionsResponse<VersionSummary> | undefined
  >(undefined);
  const [restoring, setRestoring] = useState(false);
  // Seeded from `open`, not `false`. The seed block below only arms this on the false → true
  // TRANSITION, and a node created by the guided button never has one: guidedCreateNext and
  // setFocusedNodeId land in the same batch, so the card mounts with its focus view already
  // open. The flag stayed false through the whole first resolve and the panel rendered its
  // "no preview yet" empty state for the 2-5s it took, instead of a skeleton.
  const [loadingPreview, setLoadingPreview] = useState(open);
  // False until this node's edges are known to be PERSISTED — gates every server-side
  // resolve below. See the flush effect for why.
  const [inputsPersisted, setInputsPersisted] = useState(false);
  // The selected rail item: "prompt" (the compose editor), "details", "request", or a
  // connected node's id (right pane shows that node's read-only detail).
  const [selected, setSelected] = useState<string>("prompt");
  const [evalDecision, setEvalDecision] = useState<"pass" | "fail" | null>(null);
  const [evalNote, setEvalNote] = useState("");
  // D29 approval flag — sibling of the eval signal, distinct field.
  const [approvalStatus, setApprovalStatus] = useState<ApprovalStatus>("pending");
  const [approvalNote, setApprovalNote] = useState("");
  const [approvedByName, setApprovedByName] = useState<string | null>(null);
  const [approvedAt, setApprovedAt] = useState<string | null>(null);
  const [approvalSaving, setApprovalSaving] = useState(false);
  const editable = useCanvasEditable(); // D33: false when this session is read-only
  const flushAutosave = useFlushAutosave();
  const [evalSaving, setEvalSaving] = useState(false);

  if (seed.open !== open || seed.output !== output || seed.nodeId !== nodeId) {
    const opening = open && !seed.open; // sheet just opened (false → true)
    const nodeChanged = seed.nodeId !== nodeId; // sheet reused for a different node
    setSeed({ open, output, nodeId });
    setDraft(output ?? "");
    setSelected("prompt"); // return to the compose editor on open / fresh generation
    // Re-seed the instruction buffer ONLY when opening or switching nodes — never on
    // an output change (that would clobber an in-progress instruction edit) and never
    // on the echo of our own per-keystroke write-through (that would re-introduce the
    // caret jump this buffer exists to prevent).
    if (opening || nodeChanged) setInstructionDraft(instruction);
    // Re-arm the left-panel skeleton ONLY on the open transition. The effect
    // below (keyed on [open, nodeId, slices]) is the sole thing that clears
    // it, and it does not re-run on output change — so re-arming here on a
    // regenerate/restore/save would strand it `true` forever.
    if (opening) {
      setLoadingPreview(true);
      // A reopen seeds the review fields from the cached versions straight away; with nothing
      // cached yet, the first read to arrive seeds them in full (the block below).
      setSeededVersions(versionsQuery.data);
      if (versionsQuery.data) applyVersions(versionsQuery.data);
    }
    // Re-arm the "inputs are persisted" gate the same way (see the effect below). Adjusted
    // during render rather than in that effect, which cannot set state synchronously —
    // a node switch inside an already-open sheet has to wait for its own flush.
    if (opening || nodeChanged) {
      setInputsPersisted(false);
    }
  }

  // A connected node is selected when `selected` isn't one of the fixed rail keys.
  const isNodeSelected = !RESERVED_RAIL_KEYS.includes(selected as (typeof RESERVED_RAIL_KEYS)[number]);
  const selectedNode = isNodeSelected
    ? selectedInputPreview(preview.connected, upstream, selected)
    : null;

  // Mirrors the image Prompt node's Generate button (prompt-focus-view.tsx) — the
  // flat price, folded into the button label below.
  // D559 - the flat price comes from the catalog row; the button waits for it.
  const { price: promptPrice, loading: promptPriceLoading, error: promptPriceError } = useModelPrice(PROMPT_MODEL_ID);
  const estimatedCredits = promptPrice ? promptFlatCredits(promptPrice, upstream.filter(isVisionAttachment).length) : null;
  const noPriceReason = priceUnavailableReason({ loading: promptPriceLoading, error: promptPriceError }, estimatedCredits !== null);
  // Held until the inputs are saved and resolved, and while one of them is still empty.
  const generateBlocker = promptGenerateBlocker({
    editable,
    loadingInputs: loadingPreview,
    wired: upstream,
    resolved: preview.connected,
    instruction: instructionDraft,
  });

  // D77: connected downstream Video Gen nodes are the single source of truth for the target
  // provider. None connected → the node's own selector value governs; multiple with differing
  // providers → provider-neutral (text-camera).
  const nodes = useCanvasStore((s) => s.nodes);
  const edges = useCanvasStore((s) => s.edges);
  const downstreamGen = findDescendantsOfType(nodeId, nodes, edges, "video-gen");

  // The attached images in `<IMAGE_REF_N>` order. Shared with the strip below and with the chips
  // rendered inside the generated prompt, via one filter — see visionAttachmentsOf.
  const promptRefImages = visionAttachmentsOf(mentionUpstream).map((u) => ({
    id: u.id,
    label: u.label,
    fileUrl: u.fileUrl,
  }));
  // D216 — Omni gets its own motion-prompt variant (the timecode ladder), so it maps to
  // "gemini-omni" rather than folding into Veo as it did before that variant existed.
  const providerOf = (modelId?: string): VideoProvider => {
    const provider = videos.get(modelId ?? videos.defaultId)?.provider;
    if (provider === "kling") return "kling";
    if (provider === "gemini") return "gemini-omni";
    if (provider === "seedance") return "seedance";
    return "veo";
  };
  const downstreamProviders = Array.from(
    new Set(downstreamGen.map((n) => providerOf((n.data as { modelId?: string })?.modelId))),
  );
  const locked = downstreamProviders.length >= 1;
  const mixed = downstreamProviders.length > 1;
  // Narrows the persisted value to the union, defaulting anything unrecognised to Veo. Every
  // member must be listed: a node saved as "gemini-omni" fell back to Veo here while this only
  // knew "kling", so disconnecting its video node silently changed which prompt variant it wrote.
  const selectorValue: VideoProvider =
    targetProvider === "kling" || targetProvider === "gemini-omni" || targetProvider === "seedance"
      ? targetProvider
      : "veo";
  const effectiveProvider: VideoProvider = mixed
    ? "veo"
    : locked
      ? downstreamProviders[0]
      : selectorValue;
  const lockedLabel = mixed
    ? "Mixed downstream — writing provider-neutral"
    : locked
      ? `${videos.get((downstreamGen[0].data as { modelId?: string })?.modelId ?? videos.defaultId)?.label ?? "Video model"} · set by connected video node`
      : undefined;

  // Memoized on the id list rather than the array identity: `upstream` is rebuilt on every render,
  // and a fresh dialect each time would re-run the editor's population effect and fight the caret.
  const refIdsKey = promptRefImages.map((r) => r.id).join(",");
  const labelOfRef = useCallback(
    (id: string) => mentionUpstream.find((u) => u.id === id)?.label,
    // eslint-disable-next-line react-hooks/exhaustive-deps -- keyed on the ids; `mentionUpstream` is rebuilt every render
    [refIdsKey],
  );
  const omniRefs = useMemo(() => {
    const dialectFor = REF_DIALECT_FOR_PROVIDER[effectiveProvider];
    const model = dialectFor ? dialectFor(refIdsKey ? refIdsKey.split(",") : []) : null;
    // BUG-010 — edited and saved as image ids; the model's positions exist only at send time.
    return model ? storedRefDialect(model, labelOfRef) : null;
  }, [effectiveProvider, refIdsKey, labelOfRef]);
  // Citations whose image is no longer connected — shown here, and refused by Video Gen.
  const missingRefs = useMemo(() => {
    const dialectFor = REF_DIALECT_FOR_PROVIDER[effectiveProvider];
    if (!dialectFor) return [];
    return renderRefs(draft, dialectFor(refIdsKey ? refIdsKey.split(",") : [])).missing;
  }, [effectiveProvider, refIdsKey, draft]);

  const dirty = (output ?? "") !== draft && draft.trim() !== "";
  const mode: "skeleton" | "result" | "empty" = generating
    ? "skeleton"
    : output
      ? "result"
      : "empty";

  // `preserveEvalDraft` exists for the live-refresh path only — see useNodeVersionUpdates
  // below. Every other caller is reacting to the viewer's OWN action, where re-seeding
  // from the server is the point.
  // Returns the now-active version's approval status so callers that changed WHICH version
  // is active (restore) can push it into the store — see handleRestoreVersion.
  async function fetchVersions(opts?: {
    preserveEvalDraft?: boolean;
  }): Promise<ApprovalStatus | undefined> {
    try {
      return applyVersions(await refreshVersions(), opts);
    } catch {
      /* best-effort */
    }
  }

  // Copies the ACTIVE version's review state into the fields the eval and approval controls
  // edit. Returns that version's approval status.
  function applyVersions(
    data: NodeVersionsResponse<VersionSummary>,
    opts?: { preserveEvalDraft?: boolean },
  ): ApprovalStatus {
    const active = data.versions.find((v) => v.id === data.activeVersionId);
    setEvalDecision(active?.decision ?? null);
    // The eval note is a CONTROLLED draft saved on blur, so re-seeding it mid-keystroke
    // discards whatever the viewer was typing. Harmless when they triggered the refresh
    // themselves; a silent loss when someone else's decision triggered it.
    if (!opts?.preserveEvalDraft) setEvalNote(active?.note ?? "");
    setApprovalStatus(active?.approvalStatus ?? "pending");
    setApprovalNote(active?.note ?? "");
    setApprovedByName(active?.approvedByName ?? null);
    setApprovedAt(active?.approvedAt ?? null);
    return active?.approvalStatus ?? "pending";
  }

  // Whenever the cached versions change while open — the first read, the re-check behind a
  // reopen, a live update, a refresh after our own action — re-seed the review fields from
  // them. Only the FIRST seed of an open replaces the eval note: after that it is the viewer's
  // draft (saved on blur), and a background update must not discard what they are typing.
  if (open && versionsQuery.data && versionsQuery.data !== seededVersions) {
    setSeededVersions(versionsQuery.data);
    applyVersions(versionsQuery.data, {
      // A draft belongs to the version it was typed on: a different active version re-seeds it.
      preserveEvalDraft:
        seededVersions !== undefined &&
        seededVersions.activeVersionId === versionsQuery.data.activeVersionId,
    });
  }

  /**
   * Everything below resolves this node's inputs SERVER-side, from PERSISTED edges
   * (compile-preview → resolveVideoPromptInputs). A node reached straight from the guided
   * "Create video prompt" button exists only in the client store at that moment — autosave
   * persists it on a 600ms debounce, which the fetch below used to beat, so the Connected
   * panel came up empty on first open and only filled in after a close-and-reopen.
   *
   * Flush first, then fetch. The sheet still opens instantly; `loadingPreview` (armed on the
   * open transition above) keeps the skeleton up across the flush AND the fetch behind it,
   * so the wait reads as loading rather than as "nothing is connected".
   *
   * Its own effect, not an await inside the fetch below: that one re-runs on every `slices`
   * change, and a flush per slice toggle would mean a full canvas save per checkbox.
   */
  // Wiring an input while open (the rail's Add, the gallery, a ✕) re-runs the flush and the read
  // below, so its preview shows without a close-and-reopen.
  const inputsKey = useConnectedInputsKey(upstream, open, () => {
    setInputsPersisted(false);
    setLoadingPreview(true);
  });
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    void (async () => {
      try {
        await flushAutosave();
      } catch (err) {
        console.error("[video-prompt] autosave flush failed:", err);
      }
      // Fetch even if the flush failed: autosave retries on its own, and a node whose edges
      // were already persisted must not be held hostage to an unrelated save failure.
      if (!cancelled) setInputsPersisted(true);
    })();
    return () => {
      cancelled = true;
    };
  }, [open, nodeId, flushAutosave, inputsKey]);

  useEffect(() => {
    if (!open || !inputsPersisted) return;
    let cancelled = false;

    const t = setTimeout(async () => {
      try {
        const res = await fetch(`/api/nodes/${nodeId}/compile-preview`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ slices }),
        });
        const json = await res.json();
        if (!cancelled && res.ok) {
          setPreview({
            ambient: json.ambient ?? "",
            connected: (json.connected ?? []) as ConnectedPreview[],
          });
        }
      } catch {
        /* preview is best-effort */
      } finally {
        if (!cancelled) setLoadingPreview(false);
      }
    }, 300);

    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [open, nodeId, slices, inputsPersisted]);

  async function handleEvalDecision(d: "pass" | "fail" | null) {
    if (!activeVersionId) return;
    setEvalDecision(d);
    setEvalSaving(true);
    try {
      await setVersionLabelAction(activeVersionId, { decision: d, note: evalNote.trim() || null });
      toast.success("Feedback saved");
    } catch {
      toast.error("Failed to save feedback");
    } finally {
      setEvalSaving(false);
    }
  }

  async function handleEvalNoteBlur() {
    if (!activeVersionId || evalDecision === null) return;
    setEvalSaving(true);
    try {
      await setVersionLabelAction(activeVersionId, { decision: evalDecision, note: evalNote.trim() || null });
    } catch {
      toast.error("Failed to save note");
    } finally {
      setEvalSaving(false);
    }
  }

  async function saveApproval(status: ApprovalStatus, note: string | null) {
    if (!activeVersionId) return;
    setApprovalSaving(true);
    try {
      const result = await setVersionApprovalAction(activeVersionId, { status, note });
      if (!result.ok) {
        toast.error(result.error); // a refusal is returned, not thrown (BUG-003)
        return;
      }
      setApprovalStatus(status);
      setApprovalNote(note ?? "");
      // Push into the store so the on-canvas badge refreshes immediately — without
      // this the badge stays stale until a full reload re-hydrates from the DB.
      onPatch({ approvalStatus: status });
      // Re-read so the decision thread, status icons and approver name reflect the
      // decision on the screen it was made on, not only after a reopen (D173).
      await fetchVersions();
    } catch {
      toast.error("Failed to save approval");
    } finally {
      setApprovalSaving(false);
    }
  }

  async function runGenerate() {
    setGenerating(true);
    setLastError(null);
    setEvalDecision(null);
    setEvalNote("");
    try {
      // Persist the node first: the route reads its row (see multishot-prompt-focus-view).
      await flushAutosave();
      const res = await fetch(`/api/nodes/${nodeId}/video-prompt`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          instruction: instructionDraft,
          slices,
          controls: controls ?? DEFAULT_VIDEO_CONTROLS,
          targetProvider: effectiveProvider,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(res.status === 402 ? creditRefusalMessage(json.error) : json.error ?? "Generation failed");
      }
      onPatch({ parsed: json.output });
      setActiveVersionId(json.versionId ?? null);
      await fetchVersions();
      toast.success("Motion prompt generated");
    } catch (e) {
      const message = e instanceof Error ? e.message : "Generation failed";
      setLastError(message);
      toast.error(message);
      await fetchVersions();
    } finally {
      setGenerating(false);
    }
  }

  async function handleRestoreVersion(versionId: string) {
    setRestoring(true);
    try {
      const res = await fetch(`/api/nodes/${nodeId}/restore-version`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ versionId }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Restore failed");
      onPatch({ parsed: json.output });
      setActiveVersionId(versionId);
      // The restored version carries its OWN approval state (D29 reads the badge off the
      // ACTIVE version), so the on-canvas badge has to move with the pointer — TC-106.
      const restoredStatus = await fetchVersions();
      onPatch({ approvalStatus: restoredStatus ?? "pending" });
      toast.success("Version restored");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Restore failed");
    } finally {
      setRestoring(false);
    }
  }

  async function handleSave() {
    try {
      await onSaveOutput(draft);
      onPatch({ parsed: draft });
      setActiveVersionOutput(draft); // YUV-390 — readers of the cached versions see the edit
      toast.success("Saved");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Save failed");
    }
  }

  function toggleSlice(key: KBSliceKey) {
    if (!editable) return; // D33: belt-and-braces — SliceToggles is also disabled below
    const next = slices.includes(key) ? slices.filter((k) => k !== key) : [...slices, key];
    onPatch({ kbSlices: next });
  }

  const activeRequest =
    versions.find((v) => v.id === activeVersionId)?.inputsUsed?.request ?? null;

  const reviewBadge =
    mode === "result" ? <ApprovalStatusBadge status={approvalStatus} /> : undefined;

  // D383 — one version's motion prompt, read-only: the History pane's output column, and the
  // prompt pane while an older version is on screen.
  const renderVersionOutput = (v: VersionSummary) =>
    omniRefs ? (
      <MentionInstructionEditor
        value={v.output ?? ""}
        onChange={() => {}}
        upstream={mentionUpstream}
        disabled
        dialect={omniRefs}
        className="min-h-[16rem] max-w-[65ch] flex-1 text-base"
      />
    ) : (
      <div className="max-w-[65ch] rounded-xl p-4 text-base leading-7">
        <GeneratedPromptBody text={v.output ?? ""} images={promptRefImages} />
      </div>
    );

  return (
    <PromptFocusShell
      open={open}
      onOpenChange={onOpenChange}
      nodeId={nodeId}
      title={title}
      titlePlaceholder="Motion prompt"
      onTitleCommit={(t) => onPatch({ title: t })}
      dirty={dirty}
      // Cancel, Save, then the guided next step — always shown, the same size, as in Multishot.
      // Cancel / Save enable only while the prompt has unsaved edits.
      headerActions={
        editable && (
          <>
            <Button variant="outline" size="sm" onClick={() => setDraft(output ?? "")} disabled={!dirty}>
              Cancel
            </Button>
            <Button variant="outline-primary" size="sm" onClick={handleSave} disabled={!dirty}>
              Save
            </Button>
          </>
        )
      }
      guidedInHeader
      lastError={lastError}
      generating={generating}
      versions={versions}
      activeVersionId={activeVersionId}
      restoring={restoring}
      onRestoreVersion={handleRestoreVersion}
      upstream={upstream}
      targetType="video-prompt"
      primaryRailIcon={<Clapperboard className="size-4 text-primary" />}
      primaryRailLabel="Prompt"
      selected={selected}
      onSelectedChange={setSelected}
      reviewBadge={reviewBadge}
      selectedNode={selectedNode}
      isNodeSelected={isNodeSelected}
      loadingPreview={loadingPreview}
      approvalStatus={approvalStatus}
      approvalNote={approvalNote}
      approvedByName={approvedByName}
      approvedAt={approvedAt}
      approvalSaving={approvalSaving}
      onSetApproval={saveApproval}
      onLiveVersionUpdate={() => void fetchVersions({ preserveEvalDraft: true })}
      outputLabel="Generated motion prompt"
      outputIcon={<Clapperboard className="size-3.5 text-primary" />}
      renderVersionOutput={renderVersionOutput}
    >
      {({ viewedVersion, viewedLabel, isViewingOther, approvalControls }) => {
        const shownRequest = isViewingOther ? viewedVersion?.inputsUsed?.request ?? null : activeRequest;
        return (
        <>
          {/* Prompt — the compose editor: compose (left) + generated output (right) */}
          {selected === "prompt" && (
              <div className="flex w-full min-h-0 flex-1 overflow-hidden">
                {/* Left column — compose. Instruction first (consistent with the
                    image-prompt view), then the compact control rows; the column is
                    capped so the generated prompt on the right owns the width.
                    max-w-lg rather than the image prompt's max-w-md: the frame +
                    camera-grid row is denser than the image prompt's controls. */}
                <div className="flex h-full w-[54%] shrink-0 min-h-0 flex-col overflow-hidden border-x border-primary/25 bg-card panel-raised">
                  <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
                  <div className="flex flex-col gap-4 px-6 py-4">
                  {/* Instruction — top, like the image prompt */}
                  <div className="flex flex-col gap-3">
                    <FieldLabel icon={PencilLine} label="Instruction" />
                    <MentionInstructionEditor
                      value={instructionDraft}
                      onChange={(v) => {
                        setInstructionDraft(v);
                        onPatch({ instruction: v });
                      }}
                      placeholder={DEFAULT_MOTION_INSTRUCTION}
                      upstream={mentionUpstream}
                      disabled={!editable}
                      className="min-h-16"
                    />
                  </div>

                  {/* The attached references, as pictures with the token each answers to. Sits
                      directly under the instruction because that is where they were mentioned. */}
                  <ReferenceImageStrip
                    upstream={mentionUpstream}
                    omni={effectiveProvider === "gemini-omni"}
                  />

                  {/* Target model + Speed share one row so the column stays short enough
                      not to scroll. Both hug their own chips and sit left — stretching
                      Speed across the leftover width is what wrapped its third chip. */}
                  <div className="flex items-start gap-6">
                    <div className="shrink-0">
                      <TargetProviderSelect
                        value={effectiveProvider}
                        onChange={(p) => onPatch({ targetProvider: p })}
                        lockedLabel={lockedLabel}
                      />
                    </div>
                    <div className="min-w-0 shrink-0">
                      <SpeedSelect
                        value={(controls ?? DEFAULT_VIDEO_CONTROLS).speed}
                        onChange={(v) =>
                          onPatch({
                            controls: { ...(controls ?? DEFAULT_VIDEO_CONTROLS), speed: v },
                          })
                        }
                      />
                    </div>
                  </div>

                  {/* Camera owns the full column width. The grounding still used to sit
                      beside it in a Frame column, but the animated tiles need the room more
                      than a second copy of the image does — it is still reachable as the
                      connected Image in the left rail. */}
                  <CameraSelect
                    value={(controls ?? DEFAULT_VIDEO_CONTROLS).camera}
                    onChange={(v) =>
                      onPatch({
                        controls: { ...(controls ?? DEFAULT_VIDEO_CONTROLS), camera: v },
                      })
                    }
                  />

                  </div>
                  </div>

                  {/* D435 — the same Generate every node has, at the column's foot under the
                      scrolling settings, so it never needs scrolling to reach. */}
                  <GenerateFooter
                    className="shrink-0"
                    icon={Clapperboard}
                    label={output ? "Re-generate" : "Generate motion prompt"}
                    busy={generating}
                    onClick={runGenerate}
                    disabled={imageGenerateDisabled(generateBlocker ?? noPriceReason, generating || isViewingOther, loadingPreview || promptPriceLoading)}
                    disabledReason={generateBlocker ?? noPriceReason}
                    credits={estimatedCredits}
                    estimating={promptPriceLoading}
                    notice={isViewingOther ? <ActiveOnlyNotice label={viewedLabel} /> : undefined}
                  />
                </div>

                {/* Right column — generated motion prompt output. Faintly tinted so the
                    white output card reads as the page's product against it (same
                    treatment as the image-prompt view).

                    min-w-0 is load-bearing: a flex-1 child cannot shrink below its content's
                    intrinsic width without it, so the prompt text held this column open, the row
                    overflowed, and the parent's overflow-hidden cropped the output off-screen. */}
                <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-3 overflow-y-auto px-6 py-5">
                  {/* items-start: the title wraps — the stepper anchors to the top instead of
                      drifting vertically. */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <Clapperboard className="size-3.5 text-primary" />
                      <span className="text-eyebrow">Generated motion prompt</span>
                    </div>
                  </div>

                  {isViewingOther && viewedVersion ? (
                    viewedVersion.output ? renderVersionOutput(viewedVersion) : <VersionOutputEmpty noun="prompt" />
                  ) : (
                    <>
                  {mode === "skeleton" && (
                    <div className="space-y-2.5 pt-1">
                      {Array.from({ length: 9 }).map((_, i) => (
                        <div
                          key={i}
                          className="h-4 animate-pulse rounded bg-muted-foreground/20"
                          style={{ width: `${70 + (i % 4) * 7}%` }}
                        />
                      ))}
                    </div>
                  )}

                  {mode === "empty" && (
                    <div className="flex flex-1 items-center justify-center rounded-xl border border-dashed border-border">
                      <div className="text-center px-8">
                        <Clapperboard className="size-8 mx-auto text-muted-foreground/40 mb-3" />
                        <p className="text-sm font-medium text-muted-foreground">
                          Not generated yet
                        </p>
                        <p className="mt-1 text-xs text-muted-foreground/70">
                          Connect a still, set an instruction, and click Generate.
                        </p>
                      </div>
                    </div>
                  )}

                  {mode === "result" && (
                    <>
                      {missingRefs.length > 0 && (
                        <p className="flex items-start gap-1.5 text-xs text-destructive">
                          <TriangleAlert className="mt-0.5 size-3.5 shrink-0" strokeWidth={1.5} />
                          <span>{missingRefsMessage(missingRefs)}</span>
                        </p>
                      )}
                      {/* D520 / D606 — the copilot's change to this prompt shimmers in here. */}
                      <CopilotTarget id={`${nodeId}:prompt.text`} state={copilotMark} className="flex flex-1 flex-col" contentClassName="flex flex-1 flex-col">
                      {omniRefs ? (
                        /* Omni: the SAME chip editor the Instruction uses, so a reference stays a
                           picture while it is being edited. A plain textarea turned every chip
                           back into raw `<IMAGE_REF_0>` the moment the field was focused, which is
                           where an operator is most likely to break one by hand. */
                        <MentionInstructionEditor
                          value={draft}
                          onChange={setDraft}
                          upstream={mentionUpstream}
                          disabled={!editable}
                          dialect={omniRefs}
                          placeholder="Empty — click to edit"
                          className="min-h-[16rem] max-w-[65ch] flex-1 text-base"
                        />
                      ) : (
                        /* Veo and Kling have no inline reference token, so their output stays the
                           read-first field: sentence beats with camera specs highlighted. */
                        <EditableField
                          multiline
                          value={draft}
                          onCommit={setDraft}
                          live
                          readOnly={!editable}
                          placeholder="Empty — click to edit"
                          renderDisplay={(text) => (
                            <GeneratedPromptBody text={text} images={promptRefImages} />
                          )}
                          className="min-h-[16rem] max-w-[65ch] flex-1 resize-none overflow-y-auto rounded-xl p-4 text-base leading-7 [field-sizing:fixed]"
                        />
                      )}
                      </CopilotTarget>
                    </>
                  )}
                    </>
                  )}
                </div>
              </div>
            )}

            {/* Details — Brand KB + Review (eval, approval) */}
            {selected === "details" && (
              <div className="flex w-full max-w-3xl min-h-0 flex-1 flex-col gap-6 overflow-y-auto px-6 py-6">
                <LeftSection
                  icon={Palette}
                  label="Brand KB"
                  action={
                    params?.id ? (
                      <Link
                        href={`/clients/${params.id}/kb`}
                        title="Edit Brand KB"
                        className="inline-flex items-center text-muted-foreground transition-colors hover:text-primary"
                      >
                        <ExternalLink className="size-3.5" />
                      </Link>
                    ) : undefined
                  }
                >
                  <SliceToggles selected={slices} onToggle={toggleSlice} disabled={!editable} />
                </LeftSection>

                <hr className="border-border" />

                <LeftSection icon={BadgeCheck} label="Review">
                  {mode === "result" && !!activeVersionId ? (
                    <div className="flex flex-col gap-3">
                      <InlineEvalBar
                        decision={evalDecision}
                        note={evalNote}
                        saving={evalSaving}
                        visible={mode === "result" && !!activeVersionId && !isViewingOther}
                        onDecision={handleEvalDecision}
                        onNote={setEvalNote}
                        onNoteBlur={handleEvalNoteBlur}
                      />
                      {approvalControls}
                    </div>
                  ) : (
                    <p className="text-sm text-muted-foreground">
                      Generate a motion prompt first to review and approve it.
                    </p>
                  )}
                </LeftSection>
              </div>
            )}

            {/* Sent to model — the exact request the active version sent (standalone) */}
            {selected === "request" && (
              <div className="flex w-full max-w-3xl min-h-0 flex-1 flex-col overflow-y-auto px-6 py-6">
                {shownRequest ? (
                  <ModelRequestPanel request={shownRequest} />
                ) : (
                  <p className="text-sm text-muted-foreground">
                    No request recorded for this version — generate a motion prompt to capture
                    the system prompt, compiled input, and attachments sent to the model.
                  </p>
                )}
              </div>
            )}
        </>
        );
      }}
    </PromptFocusShell>
  );
}
