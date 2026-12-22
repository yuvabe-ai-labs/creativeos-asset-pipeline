"use client";

import { selectedInputPreview } from "@/lib/nodes/canvas-picture";
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  ListVideo,
  Palette,
  BadgeCheck,
  ExternalLink,
  ListChecks,
  ChevronDown,
  TriangleAlert,
  Compass,
  Mic,
} from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { MentionInstructionEditor } from "./mention-instruction-editor";
import { dialectForCapability } from "@/lib/nodes/prompt-token-dialect";
import { multishotPromptModels } from "@/lib/nodes/multishot-models";
import { FieldLabel } from "./field-label";
import { SliceToggles } from "./slice-toggles";
import { creditRefusalMessage } from "@/lib/billing/refusal-copy";
import { GenerateFooter } from "./generate-footer";
import { useConnectedInputsKey } from "@/hooks/use-connected-inputs-key";
import { useModelPrice } from "@/hooks/queries/ai-models";
import { PROMPT_MODEL_ID, priceUnavailableReason } from "@/lib/ai-models/service-models";
import { promptFlatCredits } from "@/lib/ai-models/service-price";
import { visionAttachmentsOf, isVisionAttachment } from "@/lib/nodes/compose-message";
import type { KBSliceKey } from "@/lib/kb/parse-context";
import { ReferenceImageStrip } from "./reference-image-strip";
import { useCanvasStore } from "@/components/canvas/canvas-store-provider";
import type { UpstreamNode, ConnectedPreview } from "./connected-inputs-card";
import type { VersionSummary } from "./prompt-version-history";
import { InlineEvalBar } from "./inline-eval-bar";
import { ModelRequestPanel } from "./model-request-panel";
import { VersionOutputEmpty } from "./version-output-empty";
import { setVersionLabelAction } from "@/lib/actions/eval";
import { setVersionApprovalAction } from "@/lib/actions/approval";
import { savePromptOutputAction } from "@/lib/actions/nodes";
import { useCanvasEditable } from "@/components/canvas/canvas-editable-context";
import { useFlushAutosave } from "@/components/canvas/autosave-flush-context";
import type { ApprovalStatus } from "@/lib/approval";
import { GeneratedPromptBody } from "./generated-prompt-body";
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
import { MultishotBeatCard } from "./multishot-beat-card";
import type { BeatLineChange } from "./multishot-beat-lines";
import { beatLineRows, moveLine, retimeNotes, setLineChoice, setLineSpeaker, setLineWords } from "@/lib/dialogue/edit";
import { MultishotWriterNotes } from "./multishot-writer-notes";
import { VoLinesEditor } from "./vo-lines-editor";
import { RefineWithAI } from "./refine-with-ai";
import { RefineProgress } from "./refine-progress";
import { planMentionables } from "@/lib/nodes/plan-mentions";
import type { MultishotCut } from "@/lib/nodes/multishot-cuts";
import {
  renderPlan,
  planCitedRefIds,
  planMissingRefs,
  planIsDirty,
  planCoverage,
  setBeatText,
  setBeatCamera,
  type MultishotPlan,
  asViewablePlan,
  planLinesStale,
} from "@/lib/nodes/multishot-plan";
import { storedRefDialect, missingRefsMessage } from "@/lib/nodes/ref-binding";
import type { VoLine } from "@/lib/nodes/reel-script";
import type { RefineScope } from "@/lib/nodes/refine-suggestions";
import { useMentionUpstream } from "@/hooks/use-mention-upstream";
import { useShotPeople } from "@/hooks/use-shot-people";
import { useMergePictureNames } from "@/hooks/queries/picture-names";
import { useCanvasId } from "@/components/canvas/canvas-id-context";

type MultishotPromptFocusViewProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  nodeId: string;
  title: string;
  instruction: string;
  cutInstructions: Record<string, string>;
  plan: MultishotPlan | null;
  slices: KBSliceKey[];
  // The upstream Multishot node's cut list (READ-ONLY here) and its own id, so a beat's
  // timecode click can hand focus back to the node that actually owns the budget.
  cuts: MultishotCut[];
  /** D286 — the Multishot node's lines spanning every shot; rendered in the preview as sent. */
  sequenceVoiceover?: VoLine[];
  /** D236 — read from the upstream Multishot node. Absent = the default (Gemini Omni). */
  targetModel?: string;
  multishotNodeId: string | null;
  upstream: UpstreamNode[];
  onPatch: (patch: Record<string, unknown>) => void;
};

const SHOW_PER_BEAT_REGENERATE = true; // the per-beat rewrite + refine buttons

// The Multishot Prompt node's focus view (D231, §8). Wraps PromptFocusShell — the sheet frame,
// connected-inputs rail, version chips, approval controls and the live-update wiring are all the
// shell's — this file supplies only the "prompt" tab's body: three columns (Connected / Input /
// Output) plus a read-only Prompt sub-tab, and the "Details" / "Sent to model" tabs every other
// prompt-type view also renders through the same shell.
export function MultishotPromptFocusView({
  open,
  onOpenChange,
  nodeId,
  title,
  instruction,
  cutInstructions,
  plan,
  slices,
  cuts,
  sequenceVoiceover,
  targetModel,
  multishotNodeId,
  upstream,
  onPatch,
}: MultishotPromptFocusViewProps) {
  // The @-mention list: the wired inputs plus the script's avatar while it is in this shot.
  const mentionUpstream = useMentionUpstream(nodeId, upstream);
  const peopleLoading = useShotPeople(nodeId).loading === true;
  const mergePictureNames = useMergePictureNames(useCanvasId());
  const params = useParams<{ id: string }>();
  const setFocusedNodeId = useCanvasStore((s) => s.setFocusedNodeId);
  // The model the upstream Multishot node is currently SET to — what the next Generate will use.
  // Not what the plan on screen was written with; see `cap` below.
  // Null when no Multishot node is connected — never the default model (BUG-006).
  const connected = multishotNodeId !== null;

  // Local mirrors of the instruction / per-cut-instruction / plan props — same reasoning as
  // video-prompt-focus-view's `instructionDraft`: these round-trip through zustand + React
  // Flow's node store, and binding straight to the prop re-renders with a not-yet-synced value
  // on every keystroke. Re-seeded ONLY on open / node-switch (below) and right after an action
  // that replaces the value wholesale (Generate, Restore) — never on the echo of our own
  // per-keystroke write-through, which would fight the caret for no reason.
  const [instructionDraft, setInstructionDraft] = useState(instruction);
  const [cutDrafts, setCutDrafts] = useState<Record<string, string>>(cutInstructions);
  const [planDraft, setPlanDraft] = useState<MultishotPlan | null>(plan);
  const [outputView, setOutputView] = useState<"breakup" | "prompt">("breakup");
  // One capability for the whole view: the dialect the beats are stored in, the format the prompt
  // renders in, and the token shape `refsCitedIn` scans for must all be the SAME model's. Deriving
  // them separately is how a view ends up editing @image_1 chips into a prompt rendered as a
  // timecode ladder.
  //
  // D236 — that model is THE PLAN's (its own `targetModel` stamp), not the node's current
  // setting, and it is the same value resolve-prompt.ts renders the money path against. An
  // unstamped plan is Gemini Omni's. Only with no plan yet is there nothing to misread, and then
  // the node's model is the honest guide for what the next Generate will produce.
  //
  // D237 — STATED, never clamped. Switching the Multishot node's model does not rewrite a plan
  // already written, so the two can disagree; the operator is told, in one line, and the way out
  // is a regenerate (D239). Editing and generating both stay open. With no node connected there
  // is nothing to disagree with, so no mismatch is reported.
  const {
    plan: cap,
    node: nodeCap,
    mismatch: modelMismatch,
  } = multishotPromptModels({
    connected,
    nodeModel: targetModel,
    planModel: planDraft ? planDraft.targetModel : null,
  });
  // The rules accordion (the plan's `look`, D442), CLOSED by default (operator request
  // 2026-09-08). The ladder is the working surface and should own the column on arrival; the rules
  // are written once and then mostly left alone. Collapsed it still shows a one-line preview, so it
  // is summarised rather than hidden, which is what makes closing it safe for text sent with every
  // shot.
  const [lookOpen, setLookOpen] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [lastError, setLastError] = useState<string | null>(null);
  // ONE in flight at a time. Two concurrent refines each resolve against the planDraft they
  // captured at submit time, so the second to return would discard the first's result with no
  // error at all. This drives every button's disabled state, not just its own.
  const [refining, setRefining] = useState<{ scope: RefineScope; cutId: string | null } | null>(
    null,
  );
  const [seed, setSeed] = useState<{ open: boolean; nodeId: string }>({ open, nodeId });
  // This node's versions, from the shared cache: a reopen renders the cached list at once and
  // re-checks behind it. Versions don't depend on the node's edges, so unlike the preview
  // below they never wait for the autosave flush.
  const versionsQuery = useNodeVersions<VersionSummary>(nodeId, open);
  const refreshVersions = useRefreshNodeVersions<VersionSummary>(nodeId);
  const setActiveVersionOutput = useSetActiveVersionOutput(nodeId);
  const setActiveVersionId = useSetActiveNodeVersion(nodeId);
  const versions = useMemo(() => versionsQuery.data?.versions ?? [], [versionsQuery.data]);
  const activeVersionId = versionsQuery.data?.activeVersionId ?? null;
  // The versions the review fields below were last seeded from — see applyVersions.
  const [seededVersions, setSeededVersions] = useState<
    NodeVersionsResponse<VersionSummary> | undefined
  >(undefined);
  const [restoring, setRestoring] = useState(false);
  const [loadingPreview, setLoadingPreview] = useState(open);
  const [inputsPersisted, setInputsPersisted] = useState(false);
  const [preview, setPreview] = useState<{ connected: ConnectedPreview[] }>({ connected: [] });
  const [selected, setSelected] = useState<string>("prompt");
  const [evalDecision, setEvalDecision] = useState<"pass" | "fail" | null>(null);
  const [evalNote, setEvalNote] = useState("");
  const [approvalStatus, setApprovalStatus] = useState<ApprovalStatus>("pending");
  const [approvalNote, setApprovalNote] = useState("");
  const [approvedByName, setApprovedByName] = useState<string | null>(null);
  const [approvedAt, setApprovedAt] = useState<string | null>(null);
  const [approvalSaving, setApprovalSaving] = useState(false);
  const [evalSaving, setEvalSaving] = useState(false);
  const editable = useCanvasEditable(); // D33: false when this session is read-only
  const isReadOnly = !editable;
  // What `@` offers inside a refine note: every shot by position. Derived
  // from the CUTS rather than the plan's beats — the ladder is what the operator sees, and it
  // exists before a plan does.
  const planMentions = useMemo(() => planMentionables(cuts), [cuts]);
  const flushAutosave = useFlushAutosave();

  if (seed.open !== open || seed.nodeId !== nodeId) {
    const opening = open && !seed.open;
    const nodeChanged = seed.nodeId !== nodeId;
    setSeed({ open, nodeId });
    setSelected("prompt");
    setOutputView("breakup");
    if (opening || nodeChanged) {
      setInstructionDraft(instruction);
      setCutDrafts(cutInstructions);
      setPlanDraft(plan);
      setLoadingPreview(true);
      setInputsPersisted(false);
    }
    if (opening) {
      // A reopen seeds the review fields from the cached versions straight away; with nothing
      // cached yet, the first read to arrive seeds them in full (the block below).
      setSeededVersions(versionsQuery.data);
      if (versionsQuery.data) applyVersions(versionsQuery.data);
    }
  }

  const isNodeSelected = !RESERVED_RAIL_KEYS.includes(selected as (typeof RESERVED_RAIL_KEYS)[number]);
  const selectedNode = isNodeSelected
    ? selectedInputPreview(preview.connected, upstream, selected)
    : null;

  // The attached images in `<IMAGE_REF_N>` order — shared by every chip editor on this node
  // (sequence steer, per-cut instructions, the rules, every beat) so a reference binds to
  // the same picture wherever it is mentioned.
  const promptRefImages = visionAttachmentsOf(mentionUpstream).map((u) => ({
    id: u.id,
    label: u.label,
    fileUrl: u.fileUrl,
  }));
  const refIdsKey = promptRefImages.map((r) => r.id).join(",");
  const refIds = useMemo(() => (refIdsKey ? refIdsKey.split(",") : []), [refIdsKey]);

  // ONE dialect object for the whole view, memoized — not a fresh one per render per editor.
  //
  // `dialectForCapability` returns a new object every call, and this was previously called inline
  // in the look editor and again inside every beat card. That was only harmless because the
  // editor's sync effect ignored `dialect` in its deps; the two mistakes cancelled out. Now that
  // the effect depends on it properly, an unstable dialect would repopulate the editor on every
  // render and fight the caret — the exact failure video-prompt-focus-view.tsx already documents.
  //
  // Both inputs are stable: `refIds` is memoized on its id string above, and
  // `multishotPromptModels` returns module-level capability entries, not fresh objects.
  //
  // BUG-010 — wrapped in `storedRefDialect`: chips read from image IDS (and legacy positions),
  // and every edit serialises back to ids, so a saved plan can't be re-pointed by a disconnect.
  const labelOfRef = useCallback(
    (id: string) => mentionUpstream.find((u) => u.id === id)?.label,
    // eslint-disable-next-line react-hooks/exhaustive-deps -- keyed on the ids; `mentionUpstream` is rebuilt every render
    [refIdsKey],
  );
  const beatDialect = useMemo(
    () => storedRefDialect(dialectForCapability(cap, refIds), labelOfRef),
    [cap, refIds, labelOfRef],
  );

  // References no beat's text cites (via `planCitedRefIds`), by index into `promptRefImages` —
  // the same order-preserving `visionAttachmentsOf(upstream)` filter ReferenceImageStrip
  // applies internally, so the indices line up without a second, independent ordering.
  //
  // Since D233 the writer no longer binds references itself, so this reads as the operator's
  // own checklist: an image marked here is one nothing has been attached to yet. Uncited is
  // still a legitimate end state — a connected image the sequence never needed — but an
  // intended reference left unattached is otherwise only discoverable in the rendered video.
  const uncitedIndices = useMemo(() => {
    if (!planDraft) return undefined;
    const cited = planCitedRefIds(planDraft, cap, refIds);
    const uncited = new Set<number>();
    promptRefImages.forEach((r, i) => {
      if (!cited.has(r.id)) uncited.add(i);
    });
    return uncited;
  }, [planDraft, promptRefImages, cap, refIds]);

  // BUG-010 — cited images no longer connected. Shown below the plan; Video Gen refuses them.
  const missingRefs = useMemo(
    // D691 — not while the people are still loading: their pictures are not in `refIds` yet.
    () => (planDraft && !peopleLoading ? planMissingRefs(planDraft, cap, refIds) : []),
    [planDraft, cap, refIds, peopleLoading],
  );

  // D559 - the flat price comes from the catalog row; the button waits for it.
  const { price: promptPrice, loading: promptPriceLoading, error: promptPriceError } = useModelPrice(PROMPT_MODEL_ID);
  const estimatedCredits = promptPrice ? promptFlatCredits(promptPrice, upstream.filter(isVisionAttachment).length) : null;
  const noPriceReason = priceUnavailableReason({ loading: promptPriceLoading, error: promptPriceError }, estimatedCredits !== null);
  const totalCutSeconds = cuts.reduce((sum, c) => sum + c.seconds, 0);

  const mode: "skeleton" | "result" | "empty" = generating
    ? "skeleton"
    : planDraft
      ? "result"
      : "empty";

  // The timecodes shown on each beat card — computed the same way `renderPlan` accumulates
  // them (walk the CUTS in order, never the plan), so the ladder shown here and the one
  // actually shipped cannot disagree. Beats are already in cut order (`parsePlan` reorders
  // them server-side), so a straight zip is safe.
  const beatRows = useMemo(() => {
    if (!planDraft) return [];
    const secondsById = new Map(cuts.map((c) => [c.id, c.seconds]));
    let at = 0;
    return planDraft.beats.map((b) => {
      const seconds = secondsById.get(b.cutId);
      // A beat whose cut is gone has no timing to show — rendering 0–0s invented one (BUG-006).
      if (seconds === undefined) {
        return { cutId: b.cutId, text: b.text, camera: b.camera, cameraAt: b.cameraAt, from: null, to: null };
      }
      const from = at;
      at += seconds;
      return { cutId: b.cutId, text: b.text, camera: b.camera, cameraAt: b.cameraAt, from, to: at };
    });
  }, [planDraft, cuts]);

  // D686 §8 — each shot's placed lines with what their pickers offer; none on a plan without lines.
  const lineRows = useMemo(() => beatLineRows(planDraft), [planDraft]);

  // D279 — which cuts this plan does not write. The same function the video-generate route
  // enforces with, so this panel and that refusal cannot describe the ladder differently.
  //
  // Reads the SAVED cuts — the Multishot focus view buffers its own edits (D280), so a
  // half-finished ladder never reaches here and "not written yet" always names a real,
  // committed gap rather than an edit in progress.
  const unwritten = useMemo(
    () => new Set(planDraft ? planCoverage(planDraft, cuts).unwritten : []),
    [planDraft, cuts],
  );

  // D240 — hand edits are BUFFERED in planDraft and land in the node_versions row only on Save.
  // They used to patch the canvas store on every keystroke and never reach the database at all,
  // while `/api/nodes/[id]/upstream-images` and resolve-prompt.ts both read the version row — so
  // an edited look or beat showed on the canvas and was then silently dropped at the boundary,
  // and Video Gen billed a render against the last AI-generated plan.
  const dirty = planIsDirty(plan, planDraft);

  async function fetchVersions(opts?: { preserveEvalDraft?: boolean }) {
    try {
      applyVersions(await refreshVersions(), opts);
    } catch {
      /* best-effort */
    }
  }

  // Copies the ACTIVE version's review state into the fields the eval and approval controls
  // edit. `preserveEvalDraft` leaves the eval note — the viewer's unsaved draft — alone.
  function applyVersions(
    data: NodeVersionsResponse<VersionSummary>,
    opts?: { preserveEvalDraft?: boolean },
  ) {
    const active = data.versions.find((v) => v.id === data.activeVersionId);
    setEvalDecision(active?.decision ?? null);
    if (!opts?.preserveEvalDraft) setEvalNote(active?.note ?? "");
    setApprovalStatus(active?.approvalStatus ?? "pending");
    setApprovalNote(active?.note ?? "");
    setApprovedByName(active?.approvedByName ?? null);
    setApprovedAt(active?.approvedAt ?? null);
  }

  // Whenever the cached versions change while open — the first read, the re-check behind a
  // reopen, a live update, a refresh after our own action — re-seed the review fields from
  // them. Only the FIRST seed of an open replaces the eval note: after that it is the viewer's
  // draft, and a background update must not discard what they are typing.
  if (open && versionsQuery.data && versionsQuery.data !== seededVersions) {
    setSeededVersions(versionsQuery.data);
    applyVersions(versionsQuery.data, {
      // A draft belongs to the version it was typed on: a different active version re-seeds it.
      preserveEvalDraft:
        seededVersions !== undefined &&
        seededVersions.activeVersionId === versionsQuery.data.activeVersionId,
    });
  }

  // Same flush-then-fetch sequencing as video-prompt-focus-view: a node reached straight from
  // the guided flow exists only in the client store until autosave's debounce catches up, so
  // this flushes it before resolving inputs server-side. See that file's longer comment.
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
        console.error("[multishot-prompt] autosave flush failed:", err);
      }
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
          setPreview({ connected: (json.connected ?? []) as ConnectedPreview[] });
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
      onPatch({ approvalStatus: status });
      await fetchVersions();
    } catch {
      toast.error("Failed to save approval");
    } finally {
      setApprovalSaving(false);
    }
  }

  // Shared POST helper for every call to this node's runAction — a full generate, or a scoped
  // refine. One fetch/parse path so the callers below cannot drift on error handling.
  async function postMultishotPrompt(extra?: {
    scope?: "cut";
    cutId?: string;
    note?: string;
    plan?: MultishotPlan;
  }) {
    // The node may exist only in this browser until autosave catches up (one made a moment ago,
    // or several generated in a row while saves queue): the route reads its row, so persist
    // first or it answers "Node not found". A no-op when nothing is unsaved.
    await flushAutosave();
    const res = await fetch(`/api/nodes/${nodeId}/multishot-prompt`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        instruction: instructionDraft,
        slices,
        cutInstructions: cutDrafts,
        ...extra,
      }),
    });
    const json = await res.json();
    if (!res.ok) {
      throw new Error(res.status === 402 ? creditRefusalMessage(json.error) : json.error ?? "Generation failed");
    }
    mergePictureNames(json.pictureNames);
    return json as { plan: MultishotPlan; versionId: string | null };
  }

  /**
   * A scoped rewrite: one beat or the whole plan, optionally steered by a note.
   *
   * The response is ALREADY the merged whole — the route merges the model's narrow fragment into
   * the plan we sent before it validates or records anything. So this assigns it wholesale and
   * there is nothing to splice: the beats we did not ask about came back exactly as we sent them.
   */
  async function runRefine(scope: RefineScope, opts: { cutId?: string; note?: string } = {}) {
    if (isReadOnly || refining) return; // D33, and one in flight at a time
    // A restore in flight must win outright: it replaces planDraft wholesale from a version the
    // operator explicitly chose, and a refine that started against the pre-restore plan would
    // resolve afterward and silently discard that choice, stamping its own activeVersionId over
    // it. See the matching `restoring={restoring || !!refining}` gate on the version chips above.
    if (restoring) return;
    if (scope !== "all" && !planDraft) return;

    setRefining({ scope, cutId: opts.cutId ?? null });
    if (scope === "all") {
      setLastError(null);
      setEvalDecision(null);
      setEvalNote("");
    }
    try {
      const json = await postMultishotPrompt(
        scope === "all"
          ? // The plan rides along on a whole-sequence refine too, but only as CONTEXT: it is what
            // lets a note like "change shots 5 and 6" name beats the writer can then copy back
            // verbatim. Omitted when there is none (the first generate) and ignored by the route
            // when there is no note, so a plain Generate still writes fresh.
            { note: opts.note, ...(planDraft ? { plan: planDraft } : {}) }
          : { scope, cutId: opts.cutId, note: opts.note, plan: planDraft! },
      );
      setPlanDraft(json.plan);
      onPatch({ parsed: json.plan });
      setActiveVersionId(json.versionId ?? null);
      await fetchVersions();
      toast.success(
        scope === "cut" ? "Shot rewritten" : "Multishot prompt generated",
      );
    } catch (e) {
      const message = e instanceof Error ? e.message : "Rewrite failed";
      if (scope === "all") setLastError(message);
      toast.error(message);
      await fetchVersions();
    } finally {
      setRefining(null);
    }
  }

  async function runGenerate() {
    setGenerating(true);
    try {
      await runRefine("all");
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
      const restored = (json.output ?? null) as MultishotPlan | null;
      setPlanDraft(restored);
      onPatch({ parsed: restored });
      setActiveVersionId(versionId);
      await fetchVersions();
      toast.success("Version restored");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Restore failed");
    } finally {
      setRestoring(false);
    }
  }

  // Per-cut instruction editors were removed (operator request 2026-09-08); `cutInstructions` is
  // still read from the node and sent, there is just no surface for typing new ones. The
  // sequence-level `instruction` came back as the Direction box (D281).

  /**
   * Persist the hand-edited plan onto the ACTIVE version, in place — no new version row. Same
   * call and same reasoning as the Motion Prompt node's handleSave (video-prompt-focus-view.tsx):
   * a hand edit is a correction to the plan the operator is holding, not a new candidate to
   * compare against, and minting a version per typo would bury the generated ones in the chips.
   */
  async function handleSavePlan() {
    if (!planDraft) return;
    try {
      await savePromptOutputAction(nodeId, planDraft);
      onPatch({ parsed: planDraft }); // mirror into the store for display + clear dirty
      setActiveVersionOutput(planDraft); // YUV-390 — readers of the cached versions see the edit
      toast.success("Saved");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Save failed");
    }
  }

  /**
   * Throw the unsaved edits away and go back to the last generated / restored / saved plan.
   *
   * No confirm step, unlike the sheet's close-confirm: closing is INCIDENTAL (Escape, a click
   * outside), so it needs to ask; this button is labelled with what it does and is pressed on
   * purpose. It also re-enables every AI action on its own — `dirty` goes false the moment
   * planDraft is back to the prop, which is the same condition that dimmed them.
   */
  function handleDiscardEdits() {
    setPlanDraft(plan);
  }

  // D240 — these set planDraft ONLY. The `onPatch` that used to run per keystroke now lives in
  // handleSavePlan, beside the write that actually reaches the database.
  // Both use the FUNCTIONAL form of setState, and must keep doing so.
  //
  // Reading `planDraft` from the closure is what made a paste duplicate text across every shot: an
  // editor callback held a stale render's `planDraft`, so writing one beat also wrote back that
  // snapshot's version of every OTHER beat, resurrecting text the operator had just cleared. The
  // proximate cause was a missing dependency in the editor's paste handler, but the reason a stale
  // callback could corrupt unrelated beats at all was this closure read.
  //
  // With the updater form, the reducer always receives the CURRENT draft, so a stale caller can
  // only ever write the one beat it names — no amount of closure staleness upstream can touch its
  // neighbours. That is the property worth keeping, not the specific bug that revealed it.
  function updateLook(v: string) {
    setPlanDraft((prev) => (prev ? { ...prev, look: v } : prev));
  }

  function updateBeat(cutId: string, v: string) {
    setPlanDraft((prev) => (prev ? setBeatText(prev, cutId, v) : prev));
  }

  // D652 — same updater form as updateBeat, for the same reason. D656 — `at` is where the shot's
  // camera chip sits in its text (display only); the move itself is saved and sent as before.
  // D686 §8 — a line's pickers change the plan in code; the prompt is built again from it.
  function updateLine(change: BeatLineChange) {
    setPlanDraft((prev) => {
      if (!prev) return prev;
      const seconds = new Map(cuts.map((c) => [c.id, c.seconds]));
      if (change.kind === "move") return retimeNotes(moveLine(prev, change.lineId, change.cutId), seconds);
      // D689 — this prompt's own words and speaker; the Multishot node's lines stay as they are.
      if (change.kind === "words") return retimeNotes(setLineWords(prev, change.lineId, change.text), seconds);
      if (change.kind === "speaker") return setLineSpeaker(prev, change.lineId, change.speaker);
      return setLineChoice(prev, change.lineId, { to: change.to, onScreen: change.onScreen, delivery: change.delivery });
    });
  }

  function updateBeatCamera(cutId: string, camera: string | null, at: number | null) {
    setPlanDraft((prev) => (prev ? setBeatCamera(prev, cutId, camera, at) : prev));
  }

  function toggleSlice(key: KBSliceKey) {
    if (isReadOnly) return; // D33: belt-and-braces — SliceToggles is also disabled below
    const next = slices.includes(key) ? slices.filter((k) => k !== key) : [...slices, key];
    onPatch({ kbSlices: next });
  }

  // Durations belong to the Multishot node, not this one — clicking a beat's timecode hands
  // focus back to it instead of exposing a second, competing place to edit them. There is no
  // camera-pan primitive in this codebase to bring it into view; `setFocusedNodeId` is the same
  // "focus this node" seam GuidedNextButton uses (D35), so this at minimum returns the operator
  // to the canvas with that node addressed, and would light up its own sheet were one ever added.
  function focusTimings() {
    if (multishotNodeId) setFocusedNodeId(multishotNodeId);
    onOpenChange(false);
  }

  const activeRequest =
    versions.find((v) => v.id === activeVersionId)?.inputsUsed?.request ?? null;

  const reviewBadge =
    mode === "result" ? <ApprovalStatusBadge status={approvalStatus} /> : undefined;

  // D383 — one version's plan, read-only (the History pane, and the prompt pane while an older
  // version is on screen). A version's output is the plan object the restore route returns.
  const renderVersionOutput = (v: VersionSummary) => {
    const plan = asViewablePlan(v.output);
    if (!plan) return <VersionOutputEmpty noun="plan" />;
    return (
      <div className="flex flex-col gap-3">
        {plan.look.trim() && (
          <div className="rounded-xl border-2 border-primary/20 bg-primary/[0.03] p-3">
            <span className="text-eyebrow text-primary">Rules for every shot</span>
            <MentionInstructionEditor value={plan.look} onChange={() => {}} upstream={mentionUpstream} dialect={beatDialect} disabled />
          </div>
        )}
        <ol className="overflow-hidden rounded-xl border border-border bg-card shadow-card">
          {plan.beats.map((b, i) => (
            <li key={b.cutId} className="flex flex-col gap-1 border-b border-border px-4 py-3 last:border-b-0">
              <span className="text-eyebrow">{`Shot ${i + 1}`}</span>
              <MentionInstructionEditor value={b.text} onChange={() => {}} upstream={mentionUpstream} dialect={beatDialect} disabled />
            </li>
          ))}
        </ol>
      </div>
    );
  };

  return (
    <PromptFocusShell
      open={open}
      onOpenChange={onOpenChange}
      nodeId={nodeId}
      title={title}
      titlePlaceholder="Multishot prompt"
      onTitleCommit={(t) => onPatch({ title: t })}
      // D240 — hand edits to the plan are buffered until Save, so closing with unsaved ones must
      // confirm. (Until D240 every field patched on change and there was nothing to lose.)
      dirty={dirty}
      lastError={lastError}
      generating={generating}
      versions={versions}
      activeVersionId={activeVersionId}
      // Also gated on `refining`: a version chip switch used to race an in-flight refine —
      // click an older chip while a beat refine is in flight, and the refine's resolve would
      // overwrite planDraft with a merge computed against the pre-restore snapshot, silently
      // discarding the restore the operator just asked for. See runRefine's matching guard.
      // `dirty` joins the gate for the same reason `refining` is in it: a restore replaces
      // planDraft wholesale from a version the operator picked, silently discarding the hand
      // edits they have not saved yet (D242).
      restoring={restoring || !!refining || dirty}
      onRestoreVersion={handleRestoreVersion}
      // Cancel / Save are always shown and enable only while the plan has unsaved edits. Only a
      // plan on screen can be dirty, so `!dirty` also covers the compose state and viewing an
      // older version.
      headerActions={
        !isReadOnly && (
          <>
            <Button variant="outline" size="sm" onClick={handleDiscardEdits} disabled={!dirty}>
              Cancel
            </Button>
            <Button variant="outline-primary" size="sm" onClick={handleSavePlan} disabled={!dirty}>
              Save
            </Button>
          </>
        )
      }
      // Cancel, Save, then the guided next step — all three the same size, as in Multishot.
      guidedInHeader
      upstream={upstream}
      targetType="multishot-prompt"
      primaryRailIcon={<ListVideo className="size-4 text-primary" />}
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
      outputLabel="Generated plan"
      outputIcon={<ListVideo className="size-3.5 text-primary" strokeWidth={1.5} />}
      emptyNoun="plan"
      renderVersionOutput={renderVersionOutput}
    >
      {({ viewedVersion, viewedLabel, isViewingOther, approvalControls }) => {
        const shownRequest = isViewingOther ? viewedVersion?.inputsUsed?.request ?? null : activeRequest;
        return (
        <>
          {selected === "prompt" && (
            // Grid for the same reason as the body below: `minmax(0, 1fr)` bounds the second row
            // to the leftover height without depending on a min-h-0 chain holding all the way up.
            <div className="grid h-full w-full min-h-0 grid-rows-[auto_minmax(0,1fr)] overflow-hidden">
              <div className="flex shrink-0 items-center justify-between gap-2 border-b border-border px-6 py-3">
                <Tabs value={outputView} onValueChange={(v) => setOutputView(v as "breakup" | "prompt")}>
                  <TabsList>
                    <TabsTrigger value="breakup">Breakup</TabsTrigger>
                    <TabsTrigger value="prompt">Prompt</TabsTrigger>
                  </TabsList>
                </Tabs>
                {SHOW_PER_BEAT_REGENERATE && mode === "result" && (
                  <div className="ml-auto">
                    <RefineWithAI
                      scope="all"
                      busy={refining?.scope === "all"}
                      disabled={isReadOnly || !!refining || dirty || !connected || isViewingOther}
                      onSubmit={(note) => runRefine("all", { note })}
                      mentionables={planMentions}
                      label="Refine the whole sequence with AI"
                    />
                  </div>
                )}
              </div>

              {outputView === "prompt" ? (
                <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-6 py-5">
                  {/* Same heading row as the Breakup tab: the stepper and viewing bar belong to
                      the output column whichever tab is showing. */}
                  <div className="flex shrink-0 items-start justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <ListVideo className="size-3.5 text-primary" strokeWidth={1.5} />
                      <span className="text-eyebrow">Generated plan</span>
                    </div>
                  </div>
                  {isViewingOther && viewedVersion ? (
                    (() => {
                      const viewedPlan = asViewablePlan(viewedVersion.output);
                      return viewedPlan ? (
                        <GeneratedPromptBody text={renderPlan(viewedPlan, cuts, cap, refIds, sequenceVoiceover)} images={promptRefImages} />
                      ) : (
                        <VersionOutputEmpty noun="plan" />
                      );
                    })()
                  ) : planDraft ? (
                    <GeneratedPromptBody text={renderPlan(planDraft, cuts, cap, refIds, sequenceVoiceover)} images={promptRefImages} />
                  ) : (
                    <p className="text-sm text-muted-foreground">
                      Generate a multishot prompt first — this shows the exact compiled string,
                      rules and ladder together, as it ships.
                    </p>
                  )}
                </div>
              ) : (
                // Three columns (operator request 2026-09-08), the shape every other prompt node
                // uses: the shell's rail on the left, then INPUT and OUTPUT here. This replaces
                // the collapsible strip of 2026-09-03, which gave the output full width by
                // hiding the inputs behind two chips — reading order was lost, and this node was
                // the only prompt view where what you write and what came back were not side by
                // side.
                //
                // Output takes the larger share, which is what the strip was protecting: six
                // beats are long, and the earlier three-across layout boxed them into a third of
                // the screen. The Prompt tab still spans the full body.
                <div className="flex min-h-0 overflow-hidden">
                  {/* INPUT. Its own scroller, with Generate pinned to the foot of the column it
                      acts on — the same arrangement as the image and video prompt views. */}
                  <div className="flex h-full w-[42%] shrink-0 min-h-0 flex-col overflow-hidden border-r border-border bg-card">
                    <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-5 py-4">
                      {/* The references this sequence can cite. A reference no beat cites is
                          marked — since D233 the writer names a product in prose and leaves the
                          binding to the operator, so this marks what has not been attached yet.
                          Uncited stays legitimate for an image the sequence never needed. */}
                      {promptRefImages.length > 0 ? (
                        <ReferenceImageStrip
                          upstream={mentionUpstream}
                          omni
                          uncitedIndices={uncitedIndices}
                        />
                      ) : (
                        <p className="text-xs text-muted-foreground">
                          No reference images connected. Connect a File, Draw or Image node and
                          the writer will cite the ones each shot calls for.
                        </p>
                      )}

                      {/* D281 — the operator's Direction: what each reference is FOR. The writer
                          otherwise has to guess, and a character turnaround on a grey seamless got
                          read as the location. @-chips resolve server-side to "reference image N",
                          the same number the attached image is labelled with. Node input, not plan
                          output, so it writes through immediately and is not held by Save/Cancel. */}
                      <div className="flex flex-col gap-2">
                        <FieldLabel icon={Compass} label="Direction" />
                        <MentionInstructionEditor
                          value={instructionDraft}
                          onChange={(v) => {
                            setInstructionDraft(v);
                            onPatch({ instruction: v });
                          }}
                          placeholder="e.g. @ the turnaround is the character. Use @ the kitchen shot as the background. Follow @ the storyboard for framing."
                          upstream={mentionUpstream}
                          disabled={isReadOnly || generating || !!refining}
                          className="min-h-16"
                        />
                        {/* D319 — every reference is used: its role is read from the image unless
                            the Direction states one. */}
                        <p className="text-[0.65rem] text-muted-foreground">
                          Each reference is used for what it shows: a place as the background, panels as a storyboard, a person as the character. Say it here to change that.
                        </p>
                      </div>

                      {cuts.length === 0 ? (
                        <p className="text-sm text-muted-foreground">
                          Connect a Multishot node with at least one shot to write against.
                        </p>
                      ) : (
                        <div className="flex flex-col gap-2">
                          <FieldLabel
                            icon={ListVideo}
                            label={`Shots · ${cuts.length} · ${totalCutSeconds}s`}
                          />
                          {/* One card per cut, stacked: the cut's own text (read-only — it
                              belongs to the Multishot node) above the instruction for it. A
                              single column, because this column is now narrow and a 3-across
                              grid inside it would leave two words per line. */}
                          <div className="flex flex-col gap-2.5">
                            {cuts.map((cut, i) => (
                              <div
                                key={cut.id}
                                className="rounded-xl border border-border bg-background p-3"
                              >
                                <div className="mb-1.5 flex items-baseline justify-between gap-2">
                                  <span className="text-eyebrow text-muted-foreground">
                                    Shot {i + 1}
                                  </span>
                                  <span className="text-[0.7rem] tabular-nums text-muted-foreground">
                                    {cut.seconds}s
                                  </span>
                                </div>
                                <p className="whitespace-pre-wrap text-xs leading-relaxed text-foreground/70">
                                  {cut.text.trim() || "No shot description yet — edit the Multishot node."}
                                </p>
                                {unwritten.has(cut.id) && (
                                  <p className="mt-1.5 flex items-center gap-1 text-[0.7rem] text-destructive">
                                    <TriangleAlert className="size-3 shrink-0" strokeWidth={1.5} />
                                    Not written yet — re-generate, or write this shot.
                                  </p>
                                )}
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Generate, at the foot of the column it acts on — D435, the same pinned
                        GenerateFooter every node has. */}
                    <GenerateFooter
                      className="shrink-0 px-5"
                      icon={ListVideo}
                      label={planDraft ? "Re-generate" : "Generate multishot prompt"}
                      busy={generating}
                      onClick={runGenerate}
                      disabled={generating || isReadOnly || cuts.length === 0 || !!refining || dirty || isViewingOther || promptPriceLoading || estimatedCredits === null}
                      disabledReason={
                        isReadOnly
                          ? "This canvas is read-only."
                          : cuts.length === 0
                            ? "Add shots on the Multishot node first."
                            : refining
                              ? "A rewrite is running."
                              : dirty
                                ? "Save or discard your edits first."
                                : noPriceReason
                      }
                      credits={estimatedCredits}
                      estimating={promptPriceLoading}
                      notice={
                        <>
                          {isViewingOther && <ActiveOnlyNotice label={viewedLabel} />}
                          {unwritten.size > 0 && (
                            <p className="text-[0.7rem] text-destructive">
                              {unwritten.size === 1
                                ? "1 shot has no written prompt. Video Gen will refuse until it does."
                                : `${unwritten.size} shots have no written prompt. Video Gen will refuse until they do.`}
                            </p>
                          )}
                        </>
                      }
                    />
                  </div>

                  {/* OUTPUT. The rules first — a distinct card, never numbered, because they
                      govern every beat below and rendering them as "beat 0" would say a global
                      constraint was local to shot 1 — then every beat as a row in one container.
                      `min-w-0` is load-bearing on a flex-1 column: without it the column cannot
                      shrink below its content's intrinsic width, the row overflows, and the
                      parent's overflow-hidden crops the output off-screen. */}
                  <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
                    <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-6 py-5">
                    {/* The output's own eyebrow with the version chips beside it — the same row,
                        in the same place, that prompt-focus-view.tsx and video-prompt-focus-view.tsx
                        put them in. They were up in the tab strip, which is this node's chrome and
                        not where any other view keeps them.
                        items-start: the chips row can wrap, and should anchor to the top rather
                        than drift down beside a one-line label. */}
                    <div className="flex shrink-0 items-start justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <ListVideo className="size-3.5 text-primary" strokeWidth={1.5} />
                        <span className="text-eyebrow">Generated plan</span>
                      </div>
                    </div>

                    {/* D236/D237 — the plan on screen was written for one model and the Multishot
                        node now says another. STATED, not clamped and not blocked: the beats stay
                        editable and Generate stays live, exactly as an out-of-window ladder does
                        one node upstream. The way out is D239's — regenerate — so the sentence
                        names both models and that one action. Same shape as the ladder violation
                        on multishot-node.tsx / multishot-focus-view.tsx, so one class of problem
                        reads one way across all three surfaces. */}
                    {modelMismatch && nodeCap && (
                      <p className="flex shrink-0 items-start gap-1.5 text-xs text-destructive">
                        <TriangleAlert className="mt-0.5 size-3.5 shrink-0" strokeWidth={1.5} />
                        <span>
                          Written for {cap.label} — the Multishot node is now set to{" "}
                          {nodeCap.label}. Re-generate to write this sequence for {nodeCap.label};
                          until then it ships as {cap.label}.
                        </span>
                      </p>
                    )}
                    {/* BUG-006 — the plan outlives the edge it was written against. Say so plainly
                        instead of inventing a model for the missing node; Video Gen refuses to
                        render this plan until a Multishot node is back (resolve-prompt.ts). */}
                    {missingRefs.length > 0 && (
                      <p className="flex shrink-0 items-start gap-1.5 text-xs text-destructive">
                        <TriangleAlert className="mt-0.5 size-3.5 shrink-0" strokeWidth={1.5} />
                        <span>{missingRefsMessage(missingRefs)}</span>
                      </p>
                    )}
                    {!connected && planDraft && (
                      <p className="flex shrink-0 items-start gap-1.5 text-xs text-destructive">
                        <TriangleAlert className="mt-0.5 size-3.5 shrink-0" strokeWidth={1.5} />
                        <span>
                          No Multishot node connected. This sequence was written for {cap.label} —
                          reconnect its Multishot node to regenerate, refine or send it to Video
                          Gen.
                        </span>
                      </p>
                    )}

                    {isViewingOther && viewedVersion ? (
                      viewedVersion.output ? renderVersionOutput(viewedVersion) : <VersionOutputEmpty noun="plan" />
                    ) : (
                    <>
                    {mode === "skeleton" && (
                      <div className="space-y-2.5 pt-1">
                        {Array.from({ length: 6 }).map((_, i) => (
                          <div
                            key={i}
                            className="h-16 animate-pulse rounded-xl bg-muted-foreground/10"
                            style={{ width: `${85 + (i % 3) * 5}%` }}
                          />
                        ))}
                      </div>
                    )}

                    {mode === "empty" && (
                      <div className="flex flex-1 items-center justify-center rounded-xl border border-dashed border-border">
                        <div className="px-8 text-center">
                          <ListVideo className="mx-auto mb-3 size-8 text-muted-foreground/40" strokeWidth={1.5} />
                          <p className="text-sm font-medium text-muted-foreground">Not written yet</p>
                          <p className="mt-1 text-xs text-muted-foreground/70">
                            Write per-cut instructions (optional) and click Generate.
                          </p>
                        </div>
                      </div>
                    )}

                    {mode === "result" && planDraft && (
                      <>
                        {/* shrink-0 on both children, or the scroller above never scrolls. Flex
                            items shrink by default, and `min-height: auto` only refuses to shrink
                            an item whose overflow is `visible` — the beat container below sets
                            `overflow-hidden` for its rounded corners, which drops its automatic
                            minimum to 0. So the column squeezed the beats into whatever the look
                            block left over (428px of beats into 184px) and clipped the rest
                            inside their own rounded box. Nothing ever overflowed the scroller,
                            so `overflow-y-auto` had nothing to scroll: measured scrollHeight ===
                            clientHeight with six beats present. */}
                        {/* A whole-sequence refine keeps `mode === "result"` — unlike Generate, it
                            does not raise `generating`, so without this the only sign anything was
                            happening was a pulsing icon in the header, while every card sat greyed
                            out for no visible reason. */}
                        {refining?.scope === "all" && (
                          <div className="shrink-0">
                            <RefineProgress label="Rewriting the whole sequence…" />
                          </div>
                        )}

                        {/* D442 — "Rules for every shot": the operator's own text, sent above the
                            ladder as written. Once the writer's look & atmosphere block; the AI no
                            longer writes or rewrites it, so there is no refine here. Collapsible,
                            closed by default (operator request 2026-09-08), with a one-line
                            preview so the rules are summarised rather than hidden. */}
                        <div className="shrink-0 rounded-xl border-2 border-primary/20 bg-primary/[0.03] p-3">
                          <div className="flex items-center gap-2">
                            <Button
                              variant="ghost"
                              onClick={() => setLookOpen((v) => !v)}
                              aria-expanded={lookOpen}
                              className="h-auto gap-1.5 rounded p-0 hover:bg-transparent dark:hover:bg-transparent"
                            >
                              <ChevronDown
                                className={cn(
                                  "size-3.5 text-primary transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]",
                                  !lookOpen && "-rotate-90",
                                )}
                                strokeWidth={1.5}
                              />
                              <ListChecks className="size-3.5 text-primary" strokeWidth={1.5} />
                              <span className="text-eyebrow text-primary">Rules for every shot</span>
                            </Button>
                            {!lookOpen && (
                              <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">
                                {planDraft.look.trim() || "None yet. Add rules every shot must follow."}
                              </span>
                            )}
                          </div>
                          {lookOpen && (
                            <>
                          {/* Locked for the duration of ANY refine — a
                              keystroke here during a beat or whole-plan refine still gets persisted
                              to planDraft, and then silently discarded the instant the refine
                              resolves and overwrites the whole plan with the snapshot it captured
                              before the edit. */}
                          <MentionInstructionEditor
                            value={planDraft.look}
                            onChange={updateLook}
                            upstream={mentionUpstream}
                            dialect={beatDialect}
                            disabled={isReadOnly || !!refining}
                            placeholder="For example: the phone always stays in his left hand."
                          />
                          <p className="mt-2 text-[0.65rem] text-muted-foreground">
                            Sent above every shot exactly as written. The AI follows these and never
                            changes them.
                          </p>
                            </>
                          )}
                        </div>

                        <MultishotWriterNotes notes={planDraft.writerNotes} stale={planLinesStale(planDraft, sequenceVoiceover)} />

                        <div className="shrink-0 overflow-hidden rounded-xl border border-border bg-card shadow-card">
                          {beatRows.map((beat, i) => (
                            <MultishotBeatCard
                              key={beat.cutId}
                              index={i}
                              from={beat.from}
                              to={beat.to}
                              text={beat.text}
                              upstream={mentionUpstream}

                              dialect={beatDialect}
                              onChange={(v) => updateBeat(beat.cutId, v)}
                              camera={beat.camera}
                              cameraAt={beat.cameraAt}
                              onCameraChange={(c, at) => updateBeatCamera(beat.cutId, c, at)}
                              lines={lineRows.get(beat.cutId)}
                              onLineChange={updateLine}
                              onRerun={() => runRefine("cut", { cutId: beat.cutId })}
                              onRefine={(note) => runRefine("cut", { cutId: beat.cutId, note })}
                              mentionables={planMentions}
                              showRerun={SHOW_PER_BEAT_REGENERATE}
                              rerunning={refining?.cutId === beat.cutId}
                              onFocusTimings={focusTimings}
                              disabled={isReadOnly || (!!refining && refining.cutId !== beat.cutId)}
                              // D242 — the AI buttons only. `disabled` would also lock the editor,
                              // freezing the beat the instant it was typed into. A rewrite also
                              // needs the cuts it writes against (BUG-006).
                              aiDisabled={dirty || !connected}
                              isLast={i === beatRows.length - 1}
                            />
                          ))}
                        </div>

                        {/* The Multishot node's voiceover, which ships with this plan (renderPlan).
                            It was only visible in the Prompt tab, so the Breakup view read as if
                            the sequence had none. Read-only: it belongs to the Multishot node. */}
                        {(sequenceVoiceover?.length ?? 0) > 0 && !planDraft.lines?.length && (
                          <div className="flex shrink-0 flex-col gap-2 rounded-xl border border-border bg-card p-3 shadow-card">
                            <FieldLabel icon={Mic} label="Voiceover · whole sequence" />
                            <VoLinesEditor lines={sequenceVoiceover} readOnly />
                            <p className="text-[0.65rem] text-muted-foreground">
                              Plays over every shot. Edit it on the Multishot node.
                            </p>
                          </div>
                        )}
                      </>
                    )}
                    </>
                    )}
                    </div>

                    {/* Cancel / Save Changes live in the sheet header (headerActions below). This
                        line stays at the foot of the column: it says why every rewrite button in
                        it just dimmed. Only rendered while dirty, which is the only state in
                        which they are. */}
                    {mode === "result" && !isViewingOther && dirty && (
                      <div className="shrink-0 border-t border-border px-6 py-3">
                        <p className="text-[0.65rem] text-muted-foreground">
                          Save or discard your edits to rewrite with AI.
                        </p>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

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
                <SliceToggles selected={slices} onToggle={toggleSlice} disabled={isReadOnly} />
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
                    Generate a multishot prompt first to review and approve it.
                  </p>
                )}
              </LeftSection>
            </div>
          )}

          {selected === "request" && (
            <div className="flex w-full max-w-3xl min-h-0 flex-1 flex-col overflow-y-auto px-6 py-6">
              {shownRequest ? (
                <ModelRequestPanel request={shownRequest} />
              ) : (
                <p className="text-sm text-muted-foreground">
                  No request recorded for this version — generate a multishot prompt to capture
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
