"use client";

import { selectedInputPreview } from "@/lib/nodes/canvas-picture";
import { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  ArrowLeft,
  Sparkles,
  Palette,
  PencilLine,
  BadgeCheck,
  SlidersHorizontal,
  FileInput,
  ExternalLink,
  History,
} from "lucide-react";
import { toast } from "sonner";
import { SheetTitle } from "@/components/ui/sheet";
import { NodeFocusSheet, NodeFocusSheetContent } from "./node-focus-sheet";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { AddConnection } from "./add-connection";
import { EditableField } from "./editable-field";
import { CopilotTarget } from "@/components/journey/copilot-target";
import { useCopilotMark } from "@/components/canvas/copilot/use-copilot-mark";
import { GenerationErrorBadge } from "./generation-error-badge";
import { MentionInstructionEditor } from "./mention-instruction-editor";
import { normalizeTitle } from "@/lib/nodes/title";
import { Button } from "@/components/ui/button";
import { FieldLabel } from "./field-label";
import { GuidedNextButton } from "@/components/canvas/guided-next-button";
import { SliceToggles } from "./slice-toggles";
import { DEFAULT_INSTRUCTION } from "@/lib/nodes/prompt";
import { useModelPrice } from "@/hooks/queries/ai-models";
import { PROMPT_MODEL_ID, priceUnavailableReason } from "@/lib/ai-models/service-models";
import { promptFlatCredits } from "@/lib/ai-models/service-price";
import { isVisionAttachment } from "@/lib/nodes/compose-message";
import { creditRefusalMessage } from "@/lib/billing/refusal-copy";
import { GenerateFooter } from "./generate-footer";
import { useConnectedInputsKey } from "@/hooks/use-connected-inputs-key";
import { promptGenerateBlocker } from "@/lib/nodes/prompt-generate-blocker";
import { imageGenerateDisabled } from "@/lib/image-gen/generate-blocker";
import type { KBSliceKey } from "@/lib/kb/parse-context";
import { ShotControlsRow } from "./shot-controls-row";
import {
  deriveShotControlDefaults,
  controlHighlightTerms,
  DEFAULT_SHOT_CONTROLS,
  type ShotControls,
} from "@/lib/nodes/shot-controls";
import {
  ConnectedDetailView,
  NodeIcon,
  type UpstreamNode,
  type ConnectedPreview,
} from "./connected-inputs-card";
import type { VersionSummary } from "./prompt-version-history";
import { UsagePopover } from "./prompt-usage-popover";
import { InlineEvalBar } from "./inline-eval-bar";
import { InlineApprovalBar } from "./inline-approval-bar";
import { ModelRequestPanel } from "./model-request-panel";
import { setVersionLabelAction } from "@/lib/actions/eval";
import { setVersionApprovalAction } from "@/lib/actions/approval";
import { useCanvasPermissions } from "@/components/permissions/client-permissions";
import { useNodeVersionUpdates } from "@/hooks/use-node-version-updates";
import {
  useNodeVersions,
  useRefreshNodeVersions,
  useSetActiveNodeVersion,
  useSetActiveVersionOutput,
} from "@/hooks/queries/node-versions";
import type { NodeVersionsResponse } from "@/services/node-versions.service";
import { useCanvasEditable } from "@/components/canvas/canvas-editable-context";
import { useRailDisconnect } from "./use-rail-disconnect";
import { useFlushAutosave } from "@/components/canvas/autosave-flush-context";
import { Skeleton } from "@/components/ui/skeleton";
import type { ApprovalStatus } from "@/lib/approval";
import { PromptHistoryPane } from "./prompt-history-pane";
import { VersionOutputEmpty } from "./version-output-empty";
import { ActiveOnlyNotice } from "./active-only-notice";
import { RESERVED_RAIL_KEYS } from "./prompt-focus-shell";
import { useVersionViewing } from "@/hooks/use-version-viewing";
import { versionLabelsById } from "@/lib/generations/version-labels";
import {
  splitSentenceBeats,
  segmentByTerms,
  CAMERA_SPEC_PATTERNS,
} from "@/lib/nodes/prompt-focus";
import { ApprovalStatusBadge } from "@/components/review/approval-status-badge";
import { LeftSection } from "./focus-left-section";
import { RailItem } from "./focus-rail-item";
import { PresenterSwitch } from "./presenter-switch";
import { ShotAssetsRail } from "./shot-assets-rail";
import { useMentionUpstream } from "@/hooks/use-mention-upstream";

type PromptFocusViewProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  nodeId: string;
  title: string;
  instruction: string;
  output: string | null;
  slices: KBSliceKey[];
  controls: ShotControls | null;
  upstream: UpstreamNode[];
  onPatch: (patch: Record<string, unknown>) => void;
  onSaveOutput: (output: string) => Promise<void>;
};

export function PromptFocusView({
  open,
  onOpenChange,
  nodeId,
  title,
  instruction,
  output,
  slices,
  controls,
  upstream,
  onPatch,
  onSaveOutput,
}: PromptFocusViewProps) {
  // The @-mention list: the wired inputs plus the script's avatar while it is in this shot.
  const mentionUpstream = useMentionUpstream(nodeId, upstream);
  const params = useParams<{ id: string }>();
  // D559 - the flat price comes from the catalog row; the button waits for it.
  const { price: promptPrice, loading: promptPriceLoading, error: promptPriceError } = useModelPrice(PROMPT_MODEL_ID);
  const estimatedCredits = promptPrice ? promptFlatCredits(promptPrice, upstream.filter(isVisionAttachment).length) : null;
  const noPriceReason = priceUnavailableReason({ loading: promptPriceLoading, error: promptPriceError }, estimatedCredits !== null);
  const [draft, setDraft] = useState(output ?? "");
  // Local mirror of the instruction prop. The textarea is controlled by THIS, not
  // by the prop directly: the prop round-trips through zustand + React Flow's
  // internal node store, so binding the textarea straight to it re-renders the
  // input with a not-yet-synced value and the browser resets the caret to the end
  // on every keystroke. Local state updates synchronously, so the caret is kept.
  const [instructionDraft, setInstructionDraft] = useState(instruction);
  const [generating, setGenerating] = useState(false);
  const [lastError, setLastError] = useState<string | null>(null);
  const [preview, setPreview] = useState<{
    ambient: string;
    connected: ConnectedPreview[];
  }>({
    ambient: "",
    connected: [],
  });
  const [seed, setSeed] = useState<{
    open: boolean;
    output: string | null;
    nodeId: string;
  }>({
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
  // D383 — the version on screen (this view had chips only, and no History tab).
  const viewing = useVersionViewing(versions, activeVersionId, open);
  const labelById = versionLabelsById(versions);
  const viewed = viewing.viewed;
  const viewedLabel = viewed ? labelById.get(viewed.id) ?? "" : "";
  // Seeded from `open`, not `false` — see the note in video-prompt-focus-view.tsx: a node
  // created by the guided button mounts with its focus view already open, so the false → true
  // transition the seed block arms on never happens and the panel showed its empty state
  // instead of a skeleton for the whole first resolve.
  const [loadingPreview, setLoadingPreview] = useState(open);
  // False until this node's edges are known to be PERSISTED — gates every server-side
  // resolve below. See the flush effect for why.
  const [inputsPersisted, setInputsPersisted] = useState(false);
  // The selected rail item: "prompt" (the compose editor), "kb", "review", or a
  // connected node's id (right pane shows that node's read-only detail).
  const [selected, setSelected] = useState<string>("prompt");
  // D433 — an older version is picked in History and stays on screen there and in Sent to model
  // (what it sent), as in the other prompt views; every other tab shows the active version.
  if (viewing.isViewingOther && selected !== "history" && selected !== "request") viewing.backToActive();
  const [evalDecision, setEvalDecision] = useState<"pass" | "fail" | null>(null);
  const [evalNote, setEvalNote] = useState("");
  // D29 approval flag — sibling of the eval signal, distinct field.
  const [approvalStatus, setApprovalStatus] = useState<ApprovalStatus>("pending");
  const [approvalNote, setApprovalNote] = useState("");
  const [approvedByName, setApprovedByName] = useState<string | null>(null);
  const [approvedAt, setApprovedAt] = useState<string | null>(null);
  const [approvalSaving, setApprovalSaving] = useState(false);
  const { approve: canApprove } = useCanvasPermissions();
  const editable = useCanvasEditable(); // D33: false when this session is read-only
  // The rail's hover control (✕ / link icon) — see useRailDisconnect. A disconnected row that
  // was selected falls back to this node's own tab.
  const { removeFor } = useRailDisconnect(nodeId, (sourceId) => {
    if (selected === sourceId) setSelected("prompt");
  });
  const flushAutosave = useFlushAutosave();
  const [evalSaving, setEvalSaving] = useState(false);
  // A pending destructive action awaiting confirmation. Replaces window.confirm
  // so the prompt stays inside the design system instead of native OS chrome.
  const [confirm, setConfirm] = useState<{
    title: string;
    description: string;
    actionLabel: string;
    onConfirm: () => void;
  } | null>(null);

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
  // Cross-check highlights for the read view: the curated keywords for each set control,
  // plus camera-spec patterns (focal length, aperture) that always highlight — under an
  // Auto control those show what the model chose.
  const highlightTerms = useMemo(
    () => [...controlHighlightTerms(controls ?? DEFAULT_SHOT_CONTROLS), ...CAMERA_SPEC_PATTERNS],
    [controls],
  );
  // The compose layout owns both the "Prompt" rail item and any connected-input selection:
  // selecting a connected input swaps the CENTER column to its read-only detail; the right
  // column is ALWAYS the generated output.
  const showComposeLayout = selected === "prompt" || isNodeSelected;
  const detailNode = selectedNode;
  // Held until the inputs are saved and resolved, and while one of them is still empty.
  const generateBlocker = promptGenerateBlocker({
    editable,
    loadingInputs: loadingPreview,
    wired: upstream,
    resolved: preview.connected,
    instruction: instructionDraft,
  });

  const dirty = (output ?? "") !== draft && draft.trim() !== "";
  const mode: "skeleton" | "result" | "empty" = generating
    ? "skeleton"
    : output
      ? "result"
      : "empty";

  const instructionPlaceholder = useMemo(() => {
    const script = upstream.find((u) => u.type === "script");
    const fileCount = upstream.filter((u) => u.type === "file").length;
    if (script) {
      return `Using the reel script "${script.label || "attached"}", generate a cinematic image prompt for each visual shot…`;
    }
    if (fileCount > 0) {
      return `Referencing the ${fileCount} attached file${fileCount > 1 ? "s" : ""}, create a detailed image prompt…`;
    }
    return DEFAULT_INSTRUCTION;
  }, [upstream]);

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

  // D179: keep this panel live while it is open — the same treatment the gen focus views
  // get, so a prompt node does not silently behave differently from an image one.
  useNodeVersionUpdates(nodeId, open, () => {
    void fetchVersions({ preserveEvalDraft: true });
  });

  /**
   * Everything below resolves this node's inputs SERVER-side, from PERSISTED edges
   * (compile-preview → resolvePromptInputs). A node reached straight from the guided
   * "Create image prompt" button exists only in the client store at that moment — autosave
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
        console.error("[prompt] autosave flush failed:", err);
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

  // Seed per-shot controls from the connected shot the first time they're unset; the operator
  // can then override and we never re-derive (the `controls != null` guard).
  useEffect(() => {
    if (!open || controls != null || loadingPreview) return;
    const shotText = preview.connected.find((c) => c.type === "shot")?.text ?? "";
    onPatch({ controls: deriveShotControlDefaults(shotText) });
  }, [open, controls, loadingPreview, preview.connected, onPatch]);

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
      const res = await fetch(`/api/nodes/${nodeId}/generate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ instruction: instructionDraft, slices, controls: controls ?? DEFAULT_SHOT_CONTROLS }),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(res.status === 402 ? creditRefusalMessage(json.error) : json.error ?? "Generation failed");
      }
      onPatch({ parsed: json.output });
      setActiveVersionId(json.versionId ?? null);
      await fetchVersions();
      toast.success("Prompt generated");
    } catch (e) {
      const message = e instanceof Error ? e.message : "Generation failed";
      setLastError(message);
      toast.error(message, { duration: 6000 });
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
      setActiveVersionOutput(draft); // YUV-390 — Image Gen shows this prompt from the cache
      toast.success("Saved");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Save failed");
    }
  }

  // YUV-288: navigating away must not silently drop an unsaved manual edit to the
  // generated prompt — same guard script-focus-view.tsx already applies to its draft.
  function requestClose() {
    if (dirty) {
      setConfirm({
        title: "Discard unsaved changes?",
        description:
          "You have edits that haven't been saved. Closing now will discard them.",
        actionLabel: "Discard",
        onConfirm: () => onOpenChange(false),
      });
      return;
    }
    onOpenChange(false);
  }

  function toggleSlice(key: KBSliceKey) {
    const next = slices.includes(key)
      ? slices.filter((k) => k !== key)
      : [...slices, key];
    onPatch({ kbSlices: next });
  }

  // "Sent to model" reports on the version on screen (D383).
  const shownRequest = viewed?.inputsUsed?.request ?? null;

  const reviewBadge =
    mode === "result" ? <ApprovalStatusBadge status={approvalStatus} /> : undefined;

  const renderBeats = (text: string) => (
    <span className="block space-y-2.5">
      {splitSentenceBeats(text).map((beat, i) => (
        <span key={i} className="block">
          {segmentByTerms(beat, highlightTerms).map((seg, j) =>
            seg.highlighted ? (
              <span key={j} className="rounded bg-primary/10 px-0.5 font-bold">{seg.text}</span>
            ) : (
              <span key={j}>{seg.text}</span>
            ),
          )}
        </span>
      ))}
    </span>
  );
  const renderVersionOutput = (v: { output: string | null }) => (
    <div className="max-w-[65ch] rounded-xl p-4 text-base leading-7">{renderBeats(v.output ?? "")}</div>
  );
  return (
    <NodeFocusSheet
      open={open}
      onOpenChange={(next) => {
        if (next) onOpenChange(true);
        else requestClose();
      }}
    >
      <NodeFocusSheetContent
        className="gap-0 overflow-hidden rounded-t-2xl bg-background data-[side=bottom]:h-[92vh]"
      >
        {/* Header */}
        <div className="shrink-0 border-b">
          <div className="mx-auto w-full max-w-7xl px-6 pb-5 pt-3">
            <Button
              variant="ghost"
              size="sm"
              onClick={requestClose}
              className="-ml-2.5 gap-1.5 font-medium text-muted-foreground hover:text-foreground"
            >
              <ArrowLeft className="size-4" /> Back to canvas
            </Button>

            <header className="mt-4 flex items-start justify-between gap-4">
              <div>
                <SheetTitle className="p-0 font-display text-3xl font-semibold tracking-tight">
                  <EditableField
                    value={title || ""}
                    onCommit={(t) => onPatch({ title: normalizeTitle(t) })}
                    placeholder="Image prompt"
                    className="font-display text-3xl font-semibold tracking-tight"
                  />
                </SheetTitle>
              </div>

              <div className="flex shrink-0 items-center gap-2">
                {/* Always rendered — pre-generation it reads "0 credits used". */}
                <UsagePopover versions={versions} />
                <div className="h-6 w-px bg-border" aria-hidden />
                {/* Cancel, Save, then the guided next step — always shown, the same size, as in
                    Multishot. Cancel / Save enable only while the prompt has unsaved edits. */}
                {editable && (
                  <>
                    <Button variant="outline" size="sm" onClick={() => setDraft(output ?? "")} disabled={!dirty}>
                      Cancel
                    </Button>
                    <Button variant="outline-primary" size="sm" onClick={handleSave} disabled={!dirty}>
                      Save
                    </Button>
                  </>
                )}
                <GuidedNextButton
                  sourceId={nodeId}
                  variant="button"
                  onNavigate={() => onOpenChange(false)}
                />
              </div>
            </header>
            {lastError && !generating && (
              <div className="mt-2">
                <GenerationErrorBadge error={lastError} />
              </div>
            )}
          </div>
        </div>

        {/* Body: left rail + detail pane */}
        <div className="mx-auto flex w-full max-w-7xl min-h-0 flex-1 overflow-hidden">
          {/* Rail */}
          <nav className="flex w-56 shrink-0 flex-col gap-0.5 overflow-y-auto border-r border-border px-3 py-4">
            <RailItem
              icon={<Sparkles className="size-4 text-primary" />}
              label="Prompt"
              active={selected === "prompt"}
              onClick={() => setSelected("prompt")}
            />

            <div className="flex items-center justify-between px-2.5 pb-1 pt-3">
              <span className="text-[0.65rem] font-semibold uppercase tracking-wider text-foreground/70">
                Connected · {upstream.length}
              </span>
              <AddConnection
                targetId={nodeId}
                targetType="prompt"
                connectedIds={upstream.map((u) => u.id)}
              />
            </div>
            {upstream.length === 0 ? (
              <p className="px-2.5 text-xs text-muted-foreground">No inputs connected.</p>
            ) : (
              upstream.map((u) => {
                const remove = editable ? removeFor(u.id, u.label) : null;
                return (
                  <RailItem
                    key={u.id}
                    icon={<NodeIcon type={u.type} />}
                    label={u.label}
                    active={selected === u.id}
                    onClick={() => setSelected(u.id)}
                    onRemove={remove?.onClick}
                    removeLabel={remove?.label}
                    removeKind={remove?.kind}
                  />
                );
              })
            )}
            <PresenterSwitch promptNodeId={nodeId} />
            <ShotAssetsRail nodeId={nodeId} editable={editable} />

            <div className="mx-2.5 my-2 h-px bg-border" />
            <RailItem
              icon={<History className="size-4 text-primary" />}
              label="History"
              active={selected === "history"}
              onClick={() => setSelected("history")}
            />
            <RailItem
              icon={<SlidersHorizontal className="size-4 text-primary" />}
              label="Details"
              active={selected === "details"}
              onClick={() => setSelected("details")}
              badge={reviewBadge}
            />
            <RailItem
              icon={<FileInput className="size-4 text-primary" />}
              label="Sent to model"
              active={selected === "request"}
              onClick={() => setSelected("request")}
            />
          </nav>

          {/* Detail pane */}
          {/* A flex COLUMN, as in prompt-focus-shell.tsx, so panes inside size with flex-1 (YUV-146).
              No overflow-hidden: it would crop the raised column's left shadow.
              The columns inside own their scrolling. */}
          <div className="flex min-h-0 min-w-0 flex-1 flex-col">
            {/* Prompt — two-column compose: the instruction + controls sit in the center
                column (which swaps to a selected connected input's read-only detail), and
                the generated prompt owns the right column. */}
            {showComposeLayout && (
              <div className="flex h-full min-h-0 w-full">
                {/* Center column — instruction & controls; swaps to a connected input's
                    read-only detail when one is selected in the rail. The right column
                    stays the generated output either way. */}
                {/* Raised work surface, matching the image-gen settings column: the
                    output pane beside it is already bg-muted/20, so card + a sideways
                    shadow is all this needs to come forward. */}
                <div className="flex h-full w-[54%] shrink-0 min-h-0 flex-col overflow-hidden border-x border-primary/25 bg-card panel-raised">
                  {isNodeSelected ? (
                    detailNode ? (
                      <ConnectedDetailView node={detailNode} />
                    ) : loadingPreview ? (
                      // The panel's SHAPE while its inputs resolve (the autosave flush plus the
                      // compile-preview behind it) — a centred "Loading…" in an empty pane reads
                      // like "nothing is connected", which is the wrong impression for a node
                      // whose inputs are merely on their way.
                      <div className="flex h-full flex-col gap-4 px-6 py-6">
                        <Skeleton className="h-3 w-28" />
                        <Skeleton className="min-h-0 flex-1 rounded-xl" />
                      </div>
                    ) : (
                      <div className="flex h-full items-center justify-center px-6 py-6">
                        <p className="text-sm text-muted-foreground">This input has no preview yet.</p>
                      </div>
                    )
                  ) : (
                    <>
                  {/* Instruction + controls scroll; Generate sits under them at the column's
                      foot (D435). The connected Shot is not repeated here — it's readable via
                      its rail item on the left. */}
                  <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
                    {/* Instruction + controls */}
                    <div className="flex flex-col gap-3 px-6 py-5">
                      <FieldLabel icon={PencilLine} label="Instruction" />
                      <MentionInstructionEditor
                        value={instructionDraft}
                        onChange={(v) => {
                          setInstructionDraft(v);
                          onPatch({ instruction: v });
                        }}
                        placeholder={instructionPlaceholder}
                        upstream={mentionUpstream}
                        disabled={!editable}
                        className="min-h-20"
                      />
                      <ShotControlsRow
                        controls={controls ?? DEFAULT_SHOT_CONTROLS}
                        onChange={(next) => onPatch({ controls: next })}
                      />
                    </div>
                  </div>

                  {/* D435 — the same Generate every node has, at the column's foot under the
                      scrolling settings, so it never needs scrolling to reach. */}
                  <GenerateFooter
                    className="shrink-0"
                    label={output ? "Re-generate" : "Generate prompt"}
                    busy={generating}
                    onClick={runGenerate}
                    disabled={imageGenerateDisabled(generateBlocker ?? noPriceReason, generating || viewing.isViewingOther, loadingPreview || promptPriceLoading)}
                    disabledReason={generateBlocker ?? noPriceReason}
                    credits={estimatedCredits}
                    estimating={promptPriceLoading}
                    notice={viewing.isViewingOther ? <ActiveOnlyNotice label={viewedLabel} /> : undefined}
                  />
                    </>
                  )}
                </div>

                {/* Right column — ALWAYS the generated output. Faintly tinted so the white
                    output card reads as the page's product against it. */}
                {/* Plain, deliberately unstyled: the compose column beside it is the
                    emphasised surface, and a tinted pane here competed with it. */}
                <div className="min-h-0 flex-1 overflow-y-auto">
                  <div className="flex h-full flex-col gap-3 px-6 py-5">
                      <div className="flex shrink-0 items-start justify-between gap-2">
                        <div className="flex items-center gap-1.5">
                          <Sparkles className="size-3.5 text-primary" />
                          <span className="text-eyebrow">Generated prompt</span>
                        </div>
                      </div>

                      {viewing.isViewingOther && viewed ? (
                        viewed.output ? renderVersionOutput(viewed) : <VersionOutputEmpty noun="prompt" />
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
                        <div className="flex h-64 items-center justify-center rounded-xl border border-dashed border-border">
                          <div className="text-center px-8">
                            <Sparkles className="size-8 mx-auto text-muted-foreground/40 mb-3" />
                            <p className="text-sm font-medium text-muted-foreground">
                              Not generated yet
                            </p>
                            <p className="mt-1 text-xs text-muted-foreground/70">
                              Write an instruction and click Generate.
                            </p>
                          </div>
                        </div>
                      )}

                      {mode === "result" && (
                        <>
                          {/* Read view by default — the pane is read far more than edited. One
                              sentence per beat (the generator writes its required elements in a
                              stable order, so sentence ≈ section), measure capped at 65ch.
                              Clicking swaps to the raw-text editor; the header's Save flow is
                              unchanged — commit (blur / Cmd+Enter) only updates the draft. */}
                          {/* D520 / D606 — the copilot's change to this prompt shimmers in here. */}
                          <CopilotTarget id={`${nodeId}:prompt.text`} state={copilotMark} className="flex flex-1 flex-col" contentClassName="flex flex-1 flex-col">
                            <EditableField
                              multiline
                              value={draft}
                              onCommit={setDraft}
                              live
                              readOnly={!editable}
                              placeholder="Empty — click to edit"
                              renderDisplay={renderBeats}
                              className="min-h-64 max-w-[65ch] flex-1 resize-none overflow-y-auto rounded-xl p-4 text-base leading-7 [field-sizing:fixed]"
                            />
                          </CopilotTarget>
                        </>
                      )}
                        </>
                      )}
                    </div>
                </div>
              </div>
            )}

            {selected === "history" && (
              <PromptHistoryPane
                versions={versions}
                activeVersionId={activeVersionId}
                viewing={viewing}
                outputLabel="Generated prompt"
                outputIcon={<Sparkles className="size-3.5 text-primary" />}
                renderVersionOutput={renderVersionOutput}
                canRestore={editable}
                restoring={restoring}
                onRestore={(id) => void handleRestoreVersion(id)}
              />
            )}

            {/* Details — Brand KB + Review (eval, approval) */}
            {selected === "details" && (
              <div className="flex h-full w-full max-w-3xl min-h-0 flex-col gap-6 overflow-y-auto px-6 py-6">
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
                  <SliceToggles selected={slices} onToggle={toggleSlice} />
                </LeftSection>

                <hr className="border-border" />

                <LeftSection icon={BadgeCheck} label="Review">
                  {mode === "result" && !!activeVersionId ? (
                    <div className="flex flex-col gap-3">
                      {viewing.isViewingOther && <ActiveOnlyNotice label={viewedLabel} />}
                      <InlineEvalBar
                        decision={evalDecision}
                        note={evalNote}
                        saving={evalSaving}
                        visible={mode === "result" && !!activeVersionId && !viewing.isViewingOther}
                        onDecision={handleEvalDecision}
                        onNote={setEvalNote}
                        onNoteBlur={handleEvalNoteBlur}
                      />
                      <InlineApprovalBar
                        status={approvalStatus}
                        note={approvalNote}
                        saving={approvalSaving}
                        // R7.1/D160: not gated on `editable` — approval writes only to
                        // node_versions, outside what the D33 lock serialises.
                        canApprove={canApprove && !viewing.isViewingOther}
                        onSet={saveApproval}
                        approvedByName={approvedByName}
                        approvedAt={approvedAt}
                      />
                    </div>
                  ) : (
                    <p className="text-sm text-muted-foreground">
                      Generate a prompt first to review and approve it.
                    </p>
                  )}
                </LeftSection>
              </div>
            )}

            {/* Sent to model — the exact request the active version sent (standalone) */}
            {/* YUV-146 — sized with flex-1 in the pane's flex column, as the shell's panes are
                (prompt-focus-shell.tsx): an h-full chain broke as soon as it nested one level
                deeper, and the request was cut off instead of scrolling. */}
            {selected === "request" && (
              <div className="flex w-full max-w-3xl min-h-0 flex-1 flex-col overflow-y-auto px-6 py-6">
                {shownRequest ? (
                  <ModelRequestPanel request={shownRequest} />
                ) : (
                  <p className="text-sm text-muted-foreground">
                    No request recorded for this version — generate a prompt to capture the
                    system prompt, compiled input, and attachments sent to the model.
                  </p>
                )}
              </div>
            )}
          </div>
        </div>
      </NodeFocusSheetContent>

      <AlertDialog
        open={!!confirm}
        onOpenChange={(next) => {
          if (!next) setConfirm(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{confirm?.title}</AlertDialogTitle>
            <AlertDialogDescription>{confirm?.description}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => setConfirm(null)}>
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                confirm?.onConfirm();
                setConfirm(null);
              }}
            >
              {confirm?.actionLabel}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </NodeFocusSheet>
  );
}
