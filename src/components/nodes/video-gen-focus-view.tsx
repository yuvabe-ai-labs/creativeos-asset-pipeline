"use client";

import {
  useEffect,
  useState,
  useCallback,
  useMemo,
  useRef,
  type ReactNode,
  type SyntheticEvent,
} from "react";
import { useGenerationLock } from "@/hooks/use-generation-lock";
import { GENERATION_LOCK_COPY } from "@/lib/editor/generation-lock";
import { parseAspectRatio } from "@/lib/canvas/media-fit";
import {
  ArrowLeft,
  AudioLines,
  Sparkles,
  BadgeCheck,
  ChevronDown,
  Clapperboard,
  FileInput,
  History,
  ImageIcon,
  MapPin,
  Package,
  PencilLine,
  SlidersHorizontal,
  type LucideIcon,
} from "lucide-react";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { SheetTitle } from "@/components/ui/sheet";
import { NodeFocusSheet, NodeFocusSheetContent } from "./node-focus-sheet";
import { EditableField } from "./editable-field";
import { GenerationErrorBadge } from "./generation-error-badge";
import { normalizeTitle } from "@/lib/nodes/title";
import { Button } from "@/components/ui/button";
import {
  multishotCapabilityFor,
  multishotModelsSharingPlan,
  multishotRestrictionReason,
  checkLadder,
} from "@/lib/nodes/multishot-models";
import { totalOf, type MultishotCut } from "@/lib/nodes/multishot-cuts";
import type { MultishotPlan } from "@/lib/nodes/multishot-plan";
import { smartMergeVideoParams } from "@/lib/video-gen/params/merge";
import { autoAssignImageRoles } from "@/lib/video-gen/assign-image-roles";
import { paramsForRestore } from "@/lib/generations/version-params";
import { deriveShotDuration } from "@/lib/nodes/derive-shot-duration";
import type { ReelScript } from "@/lib/nodes/reel-script";
import {
  areFramesAndRefsExclusive,
  buildConstraintState,
  evaluateConstraints,
  reconcileLockedParams,
  reconcileRolesWithRules,
} from "@/lib/video-gen/constraints";
import { videoGenApi } from "@/lib/video-gen/api";
import { VideoGenApiError } from "@/lib/video-gen/api";
import { creditRefusalMessage } from "@/lib/billing/refusal-copy";
import { isVideoAudioEnabled, asResolutionString } from "@/lib/video-gen/cost";
import { videoEstimateUsd } from "@/lib/ai-models/video-price";
import { useCreditSettings, useModelPrice, useVideoModels } from "@/hooks/queries/ai-models";
import { paramDefaults, type VideoModels } from "@/lib/ai-models/model-lists";
import { RetiredModelNotice } from "@/components/models/retired-model-notice";
import { creditsFromUsd } from "@/lib/credits/units";
import { useCanvasStore, useCanvasStoreApi } from "@/components/canvas/canvas-store-provider";
import { useCanvasEditable } from "@/components/canvas/canvas-editable-context";
import { useCanvasPermissions } from "@/components/permissions/client-permissions";
import { useNodeVersionUpdates } from "@/hooks/use-node-version-updates";
import {
  useNodeVersions,
  useRefreshNodeVersions,
  useSetActiveNodeVersion,
} from "@/hooks/queries/node-versions";
import type { NodeVersionsResponse } from "@/services/node-versions.service";
import { useNodeUpstream, useRefreshNodeUpstream, useDropFromNodeUpstream, useAddToNodeUpstream } from "@/hooks/queries/node-upstream";
import { upstreamImageOf } from "@/lib/video-gen/upstream-image";
import { nodeLabel } from "@/lib/nodes/describe-node";
import { InlineApprovalBar } from "./inline-approval-bar";
import { ReviewAnnotationCanvas } from "@/components/review-annotations/review-annotation-canvas";
import { AnnotationPin } from "@/components/review-annotations/annotation-pin";
import { AnnotationNotePopover } from "@/components/review-annotations/annotation-note-popover";
import {
  AnnotationList,
  formatTimecode,
} from "@/components/review-annotations/annotation-list";
import { useAnnotationDrafts } from "@/components/review-annotations/use-annotation-drafts";
import {
  DiscardAnnotationsDialog,
  useDiscardAnnotationsConfirm,
} from "@/components/review-annotations/discard-annotations-dialog";
import { captureFrame, FrameCaptureError } from "@/components/review-annotations/use-frame-capture";
import { groupByTimecode } from "@/lib/review-annotations/group";
import { formatRelativeTime } from "@/lib/format/relative-time";
import type { AnnotationHandle } from "@/components/review-annotations/review-annotation-canvas";
import type { RegionBounds } from "@/lib/review-annotations/draft";
import { MAX_ANNOTATIONS_PER_DECISION } from "@/lib/review-annotations/constants";
import { ApprovalSkeleton } from "./approval-skeleton";
import {
  setVersionApprovalAction,
  markVersionApprovalSeenAction,
} from "@/lib/actions/approval";
import { standingChangeRequest, type ApprovalStatus } from "@/lib/approval";
import { useFlushAutosave } from "@/components/canvas/autosave-flush-context";
import { useRailDisconnect } from "./use-rail-disconnect";
import { useGenerationStatus } from "@/hooks/use-generation-status";
import {
  VideoGenVersionHistory,
  type VideoGenVersionSummary,
} from "./video-gen-version-history";
import { useVersionViewing } from "@/hooks/use-version-viewing";
import { VersionViewingBar } from "./version-viewing-bar";
import { ViewingTag } from "./viewing-tag";
import { GenerateFooter } from "./generate-footer";
import { MEDIA_FADE_CLASS, useMediaReady } from "@/hooks/use-media-ready";
import { VersionOutputEmpty } from "./version-output-empty";
import { ActiveOnlyNotice } from "./active-only-notice";
import { VideoGenUsagePopover } from "./video-gen-usage-popover";
import { VideoGenRequestPanel } from "./video-gen-request-panel";
import { versionLabelsById } from "@/lib/generations/version-labels";
import { VideoGenEditMenu, type VideoGenMode } from "./video-gen-edit-menu";
import { VideoGenEditPanelHeader } from "./video-gen-edit-panel-header";
import { useElementWidth } from "@/hooks/use-element-width";
import { VideoGenEditVideo } from "./video-gen-edit-video";
import type { VideoEditNodeState } from "@/lib/video-edit/record";
import { VideoGenChangeVoice, type VoiceChangeNodeState } from "./video-gen-change-voice";
import { VideoGenPresenterNotes } from "./video-gen-presenter-notes";
import { useShotPeople } from "@/hooks/use-shot-people";
import { peopleInShot } from "@/lib/avatars/people";
import { presenterDefaultVoiceId, presenterVideoNotes, unavailableModelsFor } from "@/lib/avatars/presenter";
import { Skeleton } from "@/components/ui/skeleton";
import { VideoGenParamsPanel, hasParamsInGroup } from "./video-gen-params-panel";
import {
  Accordion,
  AccordionItem,
  AccordionTrigger,
  AccordionContent,
} from "@/components/ui/accordion";
import { VideoGenConnectedSection } from "./video-gen-connected-section";
import { RailItem } from "./focus-rail-item";
import { RailPendingItem } from "./focus-rail-pending-item";
import { AddConnection } from "./add-connection";
import type { UpstreamImage, UpstreamPromptNode } from "@/lib/video-gen/api";
import { NO_PROMPT_NODE_MESSAGE, UNWRITTEN_PROMPT_MESSAGE } from "@/lib/video-gen/prompt-messages";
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
import { ActiveRulesCard } from "./video-gen-active-rules-card";
import { VideoGenShotSpine } from "./video-gen-shot-spine";
import { VideoGenModelPicker } from "./video-gen-model-picker";
import { describeShotSpine, describeDurationLabel } from "@/lib/video-gen/shot-spine";
import { readVoiceMeta } from "@/lib/voice-change/meta";

// ── Types ─────────────────────────────────────────────────────────────────────

import type { ImageRole } from "@/lib/video-gen/assign-image-roles";
import { referenceCapFor, selectReferences, unusableReferences } from "@/lib/video-gen/select-references";

type ImageInputs = {
  startFrame: boolean;
  endFrame: boolean;
  maxReferenceImages: number;
  maxImagesWithFrames?: number;
};

/** Whether a role map holds each frame, for referenceCapFor. */
function framesIn(roles: Record<string, ImageRole>) {
  const values = Object.values(roles);
  return { hasStartFrame: values.includes("start_frame"), hasEndFrame: values.includes("end_frame") };
}

// Only the generate-time "no roles assigned" confirm remains. Role assignment itself never opens
// a dialog: every such change is one click to make and one click to undo, and stacking a modal on
// the focus view's own sheet to ask about it was a nested-modal antipattern.
type DialogState = null | { type: "no-roles" };

/** Rail sections that are not a connected node — every other `selected` value is a node id. */
const FIXED_SECTIONS = ["video", "history", "details", "request"];

// Fill in default roles for any unassigned images:
// - refs available → all images get "reference" (up to the cap)
// - no refs → first unassigned = "start_frame", second = "end_frame"
function applyDefaultImageRoles(
  images: UpstreamImage[],
  inputs: ImageInputs,
  existing: Record<string, ImageRole>,
): Record<string, ImageRole> {
  if (images.length === 0) return existing;
  const roles = { ...existing };
  const unassigned = images.filter((img) => !(img.id in roles));
  if (unassigned.length === 0) return roles;

  if (inputs.maxReferenceImages > 0) {
    const usedRefs = Object.values(roles).filter((r) => r === "reference").length;
    const slots = referenceCapFor(inputs, framesIn(roles)) - usedRefs;
    unassigned.slice(0, slots).forEach((img) => { roles[img.id] = "reference"; });
  } else {
    let i = 0;
    if (inputs.startFrame && !Object.values(roles).includes("start_frame") && unassigned[i]) {
      roles[unassigned[i].id] = "start_frame";
      i++;
    }
    if (inputs.endFrame && !Object.values(roles).includes("end_frame") && unassigned[i]) {
      roles[unassigned[i].id] = "end_frame";
    }
  }
  return roles;
}

/**
 * Everything a switch to `nextModelId` implies for this node's params and image roles.
 *
 * Extracted because there are now TWO ways the model changes: the operator picking one
 * (`handleModelChange`) and the multishot lane coercing one (D232/D236 — the model is the
 * connected PLAN's, not a choice). The coercion used to patch `modelId` alone, so an Omni node
 * sitting at `resolution: "360p"` (Omni's draft tier) switched to Kling — which offers only
 * 720p/1080p/4k — kept the 360p, the select rendered an unlisted value, Generate stayed enabled,
 * and the request died as a 500 "No cost estimate available" AFTER a generation row had been
 * inserted. Two call sites, one implementation (AGENTS.md).
 *
 * PURE: returns the next state, writes none of it. That is what lets the render-phase coercion
 * call it — see the "adjust state during render" block below — without smuggling a side effect
 * into a render.
 */
function migrateVideoModelState({
  videos,
  nextModelId,
  previousModelId,
  currentParams,
  currentRoles,
  upstreamImages,
  derivedDuration,
}: {
  videos: VideoModels;
  nextModelId: string;
  /** D486 — the model being left, so a same-provider switch keeps free text (smartMergeVideoParams). */
  previousModelId: string;
  currentParams: Record<string, unknown>;
  currentRoles: Record<string, ImageRole>;
  upstreamImages: UpstreamImage[];
  /**
   * D216 — the upstream Shot's own beat total, or `null` when the derivation must not apply
   * (duration already set on this node, or no Shot upstream). Gated by the CALLER, because
   * "already set" is a prop question this function has no business knowing about.
   */
  derivedDuration: number | null;
}): {
  params: Record<string, unknown>;
  imageRoles: Record<string, ImageRole>;
  durationIsDerived: boolean;
} {
  const nextModel = videos.get(nextModelId);
  const defaults = nextModel
    ? smartMergeVideoParams(currentParams, nextModel, videos.get(previousModelId))
    : {};

  // D216 — a multi-beat shot's motion prompt is a timecode ladder; the request's duration should
  // agree with it by default. Gated to the Omni provider — its duration param is the 3–10 slider
  // this targets; applying a derived number to Veo/Kling's differently-shaped duration control
  // would 400.
  const durationIsDerived = nextModel?.provider === "gemini" && derivedDuration != null;
  if (durationIsDerived && derivedDuration != null) defaults.duration = derivedDuration;

  // Migrate image roles — remove roles the new model doesn't support
  const nextInputs = nextModel?.imageInputs;
  const roles = { ...currentRoles };
  let startFrameAssigned = Object.values(roles).includes("start_frame");

  if (nextInputs) {
    for (const [imageId, role] of Object.entries(roles)) {
      const invalid =
        (role === "reference" && nextInputs.maxReferenceImages === 0) ||
        (role === "end_frame" && !nextInputs.endFrame) ||
        (role === "start_frame" && !nextInputs.startFrame);

      if (invalid) {
        if (!startFrameAssigned && nextInputs.startFrame) {
          roles[imageId] = "start_frame";
          startFrameAssigned = true;
        } else {
          delete roles[imageId];
        }
      }
    }
  }

  const nextRules = nextModel?.rules;

  // Capability migration above only knows startFrame/endFrame/maxReferenceImages, and the
  // default fill happily adds references on top of existing frames — so reconcile against the
  // new model's RULES before persisting, or the node is written in a state the API rejects.
  const imageRoles = reconcileRolesWithRules(
    nextRules,
    nextInputs ? applyDefaultImageRoles(upstreamImages, nextInputs, roles) : roles,
    defaults,
  );

  // Commit any constraint-locked values into params so they persist after the lock clears.
  const nextConstraints = evaluateConstraints(
    nextRules,
    buildConstraintState(imageRoles, defaults),
  );

  return {
    params: { ...defaults, ...nextConstraints.lockedParams },
    imageRoles,
    durationIsDerived,
  };
}

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  nodeId: string;
  title: string;
  videoUrl: string | null;
  modelId?: string;
  params?: Record<string, unknown>;
  imageRoles: Record<string, ImageRole>;
  voiceChange?: VoiceChangeNodeState;
  videoEdit?: VideoEditNodeState;
  /** D567 — the retired model this node was moved off when the canvas opened. */
  retiredModelId?: string;
  onPatch: (patch: Record<string, unknown>) => void;
};

// ── Section header (matches image-gen-focus-view.tsx LeftSection pattern) ─────

function LeftSection({
  icon: Icon,
  label,
  badge,
  open,
  onToggle,
  children,
}: {
  icon: LucideIcon;
  label: string;
  badge?: string;
  open?: boolean;
  onToggle?: () => void;
  children: ReactNode;
}) {
  return (
    <div>
      <div
        role={onToggle ? "button" : undefined}
        tabIndex={onToggle ? 0 : undefined}
        aria-expanded={onToggle ? open : undefined}
        className={cn(
          "mb-2 flex w-full items-center justify-between text-left",
          onToggle && "cursor-pointer select-none",
        )}
        onClick={onToggle}
        onKeyDown={
          onToggle
            ? (e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  onToggle();
                }
              }
            : undefined
        }
      >
        <div className="flex items-center gap-1.5">
          <Icon className="size-3.5 text-primary" strokeWidth={1.5} />
          <span className="text-eyebrow">{label}</span>
        </div>
        <div className="flex items-center gap-2">
          {badge && (
            <span className="text-xs text-muted-foreground">{badge}</span>
          )}
          {onToggle !== undefined && (
            <ChevronDown
              className={cn(
                "size-3.5 text-muted-foreground transition-transform duration-200",
                open && "rotate-180",
              )}
              strokeWidth={1.5}
            />
          )}
        </div>
      </div>
      {children}
    </div>
  );
}

// ── Connected item detail view ────────────────────────────────────────────────

function VideoGenDetailPanel({
  item,
  promptNode,
  images,
  imageRoles,
  imageInputs,
  onRoleChange,
  onBack,
}: {
  item: { id: string; type: "prompt" | "image" };
  promptNode: UpstreamPromptNode | null;
  images: UpstreamImage[];
  imageRoles: Record<string, ImageRole>;
  imageInputs: {
    startFrame: boolean;
    endFrame: boolean;
    maxReferenceImages: number;
  };
  onRoleChange: (imageId: string, role: ImageRole) => void;
  onBack: () => void;
}) {
  const image =
    item.type === "image" ? images.find((img) => img.id === item.id) : null;
  const referenceCount = Object.values(imageRoles).filter(
    (r) => r === "reference",
  ).length;

  function getTooltip(role: ImageRole): string | null {
    if (role === "start_frame" && !imageInputs.startFrame)
      return "Not supported by this model";
    if (role === "end_frame" && !imageInputs.endFrame)
      return "Not supported by this model";
    if (role === "reference") {
      if (imageInputs.maxReferenceImages === 0)
        return "Not supported by this model";
      if (
        referenceCount >= imageInputs.maxReferenceImages &&
        imageRoles[item.id] !== "reference"
      )
        return `Max ${imageInputs.maxReferenceImages} reference image${imageInputs.maxReferenceImages === 1 ? "" : "s"}`;
    }
    return null;
  }

  return (
    <div className="flex w-full max-w-5xl flex-col gap-4 px-6 py-6">
      <Button
        type="button"
        variant="ghost"
        onClick={onBack}
        className="h-auto gap-1.5 self-start border-0 p-0 text-muted-foreground transition-colors hover:bg-transparent hover:text-foreground"
      >
        <ArrowLeft className="size-4" strokeWidth={1.5} /> Back to video
      </Button>

      {item.type === "prompt" && promptNode && (
        <div className="flex min-h-0 flex-1 flex-col gap-3">
          <span className="text-eyebrow">Motion prompt</span>
          <div className="min-h-0 flex-1 overflow-y-auto rounded-xl border border-border bg-muted/20 p-5">
            {promptNode.text ? (
              <p className="whitespace-pre-wrap text-sm leading-relaxed text-foreground/80">
                {promptNode.text}
              </p>
            ) : (
              <p className="text-sm italic text-muted-foreground">
                No motion prompt generated yet — generate from the video-prompt
                node first.
              </p>
            )}
          </div>
        </div>
      )}

      {item.type === "image" && image && (
        <div className="flex flex-col gap-4">
          {/* Cap the image height so the role buttons stay visible without scrolling. */}
          <div className="flex items-center justify-center overflow-hidden rounded-xl border border-border bg-muted/10">
            <img
              src={image.imageUrl}
              alt="Connected image"
              className="max-h-[52vh] w-auto max-w-full object-contain"
            />
          </div>
          <TooltipProvider>
            <div className="flex justify-center gap-3">
              {(["start_frame", "end_frame", "reference"] as const).map(
                (role) => {
                  const label =
                    role === "start_frame"
                      ? "Start frame"
                      : role === "end_frame"
                        ? "End frame"
                        : "Reference";
                  const tooltip = getTooltip(role);
                  const disabled = tooltip !== null;
                  const active = imageRoles[item.id] === role;
                  return (
                    <Tooltip key={role}>
                      <TooltipTrigger render={<span />}>
                        <Button
                          type="button"
                          variant="ghost"
                          aria-disabled={disabled}
                          onClick={() =>
                            !disabled && onRoleChange(item.id, role)
                          }
                          className={cn(
                            "h-auto rounded-lg border px-4 py-2 transition-colors",
                            active
                              ? "border-primary bg-primary text-primary-foreground hover:bg-primary hover:text-primary-foreground dark:hover:bg-primary"
                              : "border-border bg-background text-foreground hover:bg-muted hover:text-foreground dark:hover:bg-muted",
                            disabled && "cursor-not-allowed opacity-40",
                          )}
                        >
                          {label}
                        </Button>
                      </TooltipTrigger>
                      {tooltip && (
                        <TooltipContent side="top">{tooltip}</TooltipContent>
                      )}
                    </Tooltip>
                  );
                },
              )}
            </div>
          </TooltipProvider>
        </div>
      )}
    </div>
  );
}

// ── Main focus view ───────────────────────────────────────────────────────────

export function VideoGenFocusView({
  open,
  onOpenChange,
  nodeId,
  title,
  videoUrl,
  modelId: modelIdProp,
  params: paramsProp,
  imageRoles: imageRolesProp,
  voiceChange: voiceChangeProp,
  videoEdit: videoEditProp,
  retiredModelId,
  onPatch,
}: Props) {
  const videos = useVideoModels();
  const initialModelId = modelIdProp ?? videos.defaultId;

  const [modelId, setModelId] = useState(initialModelId);
  const [params, setParams] = useState<Record<string, unknown>>(
    () => paramsProp ?? paramDefaults(videos.specOrDefault(initialModelId).params),
  );
  // What this node is fed, from the shared cache: a reopen (or a hover before it) shows the last
  // known inputs at once. Shown only — every write and Generate wait for `loadingConnected` to
  // clear, which happens after the post-flush re-read confirms the inputs (see persistThenRefresh).
  const upstreamQuery = useNodeUpstream(nodeId);
  const refreshUpstreamQuery = useRefreshNodeUpstream(nodeId);
  const dropFromUpstream = useDropFromNodeUpstream(nodeId);
  const addToUpstream = useAddToNodeUpstream(nodeId);
  const upstreamImages = useMemo<UpstreamImage[]>(
    () => upstreamQuery.data?.images ?? [],
    [upstreamQuery.data],
  );
  const promptNode: UpstreamPromptNode | null = upstreamQuery.data?.promptNode ?? null;
  // D299, D686 — the script's people in this shot. Model limits apply to all of them; the presenter
  // notes and default voice only when one person is in the shot.
  const { people: shotPeople } = useShotPeople(promptNode?.id);
  const inShotAvatars = useMemo(() => peopleInShot(shotPeople).map((p) => p.avatar), [shotPeople]);
  const presenterAvatar = inShotAvatars.length === 1 ? inShotAvatars[0] : null;
  // This node's versions, from the shared cache: a reopen renders the cached list at once and
  // re-checks behind it.
  const versionsQuery = useNodeVersions<VideoGenVersionSummary>(nodeId, open);
  const refreshVersions = useRefreshNodeVersions<VideoGenVersionSummary>(nodeId);
  const setActiveVersionId = useSetActiveNodeVersion(nodeId);
  const versions = useMemo(() => versionsQuery.data?.versions ?? [], [versionsQuery.data]);
  const activeVersionId = versionsQuery.data?.activeVersionId ?? null;
  const loadingVersions = open && versionsQuery.isPending;
  // The versions the approval fields below were last seeded from.
  const [seededVersions, setSeededVersions] = useState<
    NodeVersionsResponse<VideoGenVersionSummary> | undefined
  >(undefined);
  // ── D243 review annotations (video): paint on a PAUSED FRAME, not the player ──
  const videoRef = useRef<HTMLVideoElement>(null);
  const [videoPaused, setVideoPaused] = useState(true);
  const [videoDurationMs, setVideoDurationMs] = useState(0);
  // D384 — the player's shape: measured from the video, else the version's setting, else 9:16.
  const [playerShape, setPlayerShape] = useState<{ url: string; ratio: number } | null>(null);
  const [reviewAnnotating, setReviewAnnotating] = useState(false);
  // D284 — the right column's video-vs-workspace mode; the two never combine (see the toggle
  // below the version history's annotate control).
  const [changeVoiceOpen, setChangeVoiceOpen] = useState(false);
  // D483 — Edit, the other centre-column mode. Never on together with Edit voice.
  const [editVideoOpen, setEditVideoOpen] = useState(false);
  const [capturedFrame, setCapturedFrame] = useState<{
    base64: string;
    timecodeMs: number;
  } | null>(null);
  const [pendingBounds, setPendingBounds] = useState<RegionBounds | null>(null);
  const [openTimecode, setOpenTimecode] = useState<number | null>(null);
  // D250: which stored annotation's note is open, shared by the list and the player
  // overlay — the same contract the image view uses, so both surfaces behave alike.
  const [openAnnotationSeq, setOpenAnnotationSeq] = useState<number | null>(null);
  const reviewCanvasRef = useRef<AnnotationHandle>(null);
  const reviewDrafts = useAnnotationDrafts();
  const discardConfirm = useDiscardAnnotationsConfirm();
  // D29 approval flag — R10.1. video-gen-node.tsx has always rendered ApprovalBadge, but
  // this focus view had no control able to change it, so a video read "Pending" forever.
  const [approvalStatus, setApprovalStatus] = useState<ApprovalStatus>("pending");
  const [approvalNote, setApprovalNote] = useState("");
  const [approvedByName, setApprovedByName] = useState<string | null>(null);
  const [approvedAt, setApprovedAt] = useState<string | null>(null);
  const [approvalSaving, setApprovalSaving] = useState(false);
  const [restoring, setRestoring] = useState(false);
  // D383 — which version the output column shows. Moving off the active version switches off
  // the modes that act on the active output.
  const viewing = useVersionViewing(versions, activeVersionId, open, () => {
    setReviewAnnotating(false);
    setChangeVoiceOpen(false);
    setEditVideoOpen(false);
    setCapturedFrame(null);
    setOpenTimecode(null);
  });
  // D216 — true while the `duration` param is showing a value derived from the upstream Shot's
  // own beats rather than the model spec's flat default. Cleared the instant the operator edits
  // duration directly, so their edit is never silently overwritten by a later re-derivation.
  const [durationIsDerived, setDurationIsDerived] = useState(false);
  // The selected rail item: "video" (settings + preview), "history", "details", or a connected
  // node's id (middle column shows that node's role/detail view). Mirrors image-gen-focus-view.
  const focusStoreApi = useCanvasStoreApi();
  // Initialised from the store, not just updated on the open TRANSITION: arriving from a
  // navbar-inbox link can mount this view already open, in which case the transition never
  // fires and the requested section would be lost.
  const [selected, setSelected] = useState<string>(
    () => (open ? focusStoreApi.getState().focusSection : null) ?? "video",
  );
  // Only the Advanced group collapses (Audio / Multi-Shot / Negative Prompt); Frames and
  // Output settings are always expanded. Defaults closed so the panel opens uncluttered.
  const [pendingDialog, setPendingDialog] = useState<DialogState>(null);

  // Seeded from `open`, not `false`. The seed block below re-arms this on the false → true
  // TRANSITION, which any path that mounts the view ALREADY open never has: guidedCreateNext
  // and setFocusedNodeId land in the same batch, so the card mounts with its focus view open,
  // and the rail rendered "No inputs connected." instead of a skeleton. (`loadingVersions`,
  // above, is derived from the versions cache and cannot hit this.)
  //
  // True until this open's post-flush read of the inputs has landed: every write that depends on
  // them (role auto-assign and pruning, the multishot model) and Generate wait for it. The rail
  // only shows a skeleton while there is also nothing cached to show (`showConnectedSkeleton`).
  const [loadingConnected, setLoadingConnected] = useState(open);
  const [pendingInputs, setPendingInputs] = useState<{ id: string; label: string }[]>([]);
  const showConnectedSkeleton = loadingConnected && !upstreamQuery.data;

  const { isGenerating, isChangingVoice, isEditingVideo, lastError, setGenerating, setLastError } =
    useGenerationStatus(nodeId);

  // D493 — the centre column's mode, picked from the Edit menu on the take (Generate is the
  // default; an edit panel's back arrow returns to it). Opening an edit closes anything that can't
  // combine with it (the annotate mode, a captured frame); every panel lives in the centre
  // column's video pane.
  // D493 — the active take's frame width: the VIDEO header takes it, so the Edit menu sits on the
  // take's right edge at any column width instead of floating past a narrow 9:16 video.
  const [measurePlayerBox, playerBoxWidth] = useElementWidth<HTMLDivElement>();
  const centreMode: VideoGenMode = editVideoOpen ? "edit" : changeVoiceOpen ? "voice" : "generate";
  const setCentreMode = (next: VideoGenMode) => {
    setEditVideoOpen(next === "edit");
    setChangeVoiceOpen(next === "voice");
    setSelected("video");
    if (next === "generate") return;
    setReviewAnnotating(false);
    setCapturedFrame(null);
    setOpenTimecode(null);
  };

  // Reset detail view when the sheet opens or switches to a different node; re-arm skeletons.
  const [openNodeSeed, setOpenNodeSeed] = useState({ open, nodeId });
  if (openNodeSeed.open !== open || openNodeSeed.nodeId !== nodeId) {
    setOpenNodeSeed({ open, nodeId });
    setPendingDialog(null);
    if (open) {
      // Normally the video pane — but a programmatic open from the review drawer or the
      // navbar inbox asks for "details", where sign-off lives. Landing on the video pane
      // would make a reviewer hunt for the control they were sent here to use.
      const requested = focusStoreApi.getState().focusSection;
      setSelected(requested ?? "video");
      // D284 — reopening while a voice change runs lands back in Edit voice, where it was
      // started; otherwise on the generate settings.
      setChangeVoiceOpen(isChangingVoice && !requested);
      // D483 — and while an edit runs, back in Edit.
      setEditVideoOpen(isEditingVideo && !requested);
      setLoadingConnected(true);
      // Re-seed the approval fields from the versions on every open (see the block below).
      setSeededVersions(undefined);
    }
  }

  // Whenever the cached versions change while open — the first read, the re-check behind a
  // reopen, a live update, a refresh after our own action — re-seed the approval fields from
  // the active version. (The canvas-store mirror of the same data is an effect further down:
  // a store write may not happen during render.)
  if (open && versionsQuery.data && versionsQuery.data !== seededVersions) {
    setSeededVersions(versionsQuery.data);
    const { versions: vs, activeVersionId: activeId } = versionsQuery.data;
    const active = vs.find((v) => v.id === activeId);
    setApprovalStatus(active?.approvalStatus ?? "pending");
    setApprovalNote(active?.note ?? "");
    setApprovedByName(active?.approvedByName ?? null);
    setApprovedAt(active?.approvedAt ?? null);
  }

  // D284 — a voice change that becomes known while the view is open (the running-job lookup
  // lands after the sheet opens, or it was started from another tab) opens Edit voice too.
  // Only on the false → true edge, so switching Edit voice off mid-change sticks.
  const [seenChangingVoice, setSeenChangingVoice] = useState(isChangingVoice);
  if (seenChangingVoice !== isChangingVoice) {
    setSeenChangingVoice(isChangingVoice);
    if (isChangingVoice && open && !changeVoiceOpen) {
      setChangeVoiceOpen(true);
      setEditVideoOpen(false);
      setSelected("video");
      setReviewAnnotating(false);
    }
  }

  // D483 — the same for an edit: one that becomes known while the view is open opens Edit.
  const [seenEditingVideo, setSeenEditingVideo] = useState(isEditingVideo);
  if (seenEditingVideo !== isEditingVideo) {
    setSeenEditingVideo(isEditingVideo);
    if (isEditingVideo && open && !editVideoOpen) {
      setEditVideoOpen(true);
      setChangeVoiceOpen(false);
      setSelected("video");
      setReviewAnnotating(false);
    }
  }

  // Clear the one-shot section request once this view has consumed it, so opening any
  // other node afterwards goes to its own default. Guarded on `open`, so the many closed
  // focus views mounted across the canvas never clear a request meant for one of them.
  useEffect(() => {
    if (open) focusStoreApi.getState().setFocusSection(null);
  }, [open, focusStoreApi]);

  const editable = useCanvasEditable(); // D33: false when this session is read-only
  const generationLock = useGenerationLock(nodeId);
  const lockReason = generationLock ? GENERATION_LOCK_COPY[generationLock].short : null;
  const { approve: canApprove } = useCanvasPermissions();
  const flushAutosave = useFlushAutosave();

  // Stable ref for onPatch — breaks the useCallback → useEffect dep cycle
  const onPatchRef = useRef(onPatch);
  useEffect(() => { onPatchRef.current = onPatch; });

  // D236 — the grandparent Multishot node's `targetModel`, resolved from the canvas store the
  // same way multishot-prompt-node.tsx does (edges filtered for `e.target === <id>`, then the
  // source node of type "multishot"). `promptNode` here comes from the /upstream-images route
  // (UpstreamPromptNode: `{ id, type, text }`) and does NOT carry the Multishot node's data, so
  // this cannot be read off it directly — and it is client state already loaded in the store, so
  // no fetch is added.
  //
  // D430 — the lane is read from the canvas store's edges, which the client has the instant a
  // connection is drawn, not from `promptNode`: that comes from /upstream-images after the
  // autosave flush, so the view opened on the single-shot layout and rearranged itself a second
  // later. Only while open: this view is mounted for every Video Gen node, and a closed one must
  // not scan the edges on every store change.
  const multishotPromptId = useCanvasStore((s) => {
    if (!open) return null;
    for (const e of s.edges) {
      if (e.target === nodeId && s.nodes.find((n) => n.id === e.source)?.type === "multishot-prompt") {
        return e.source;
      }
    }
    return null;
  });
  // The Multishot node behind that prompt: where the shots (and so the duration) are edited.
  const multishotNodeId = useCanvasStore((s) => {
    if (!multishotPromptId) return null;
    const sourceIds = s.edges.filter((e) => e.target === multishotPromptId).map((e) => e.source);
    return s.nodes.find((n) => sourceIds.includes(n.id) && n.type === "multishot")?.id ?? null;
  });
  const upstreamMultishotTargetModel = useCanvasStore((s) => {
    if (!multishotNodeId) return undefined;
    const multishotNode = s.nodes.find((n) => n.id === multishotNodeId);
    return (multishotNode?.data as { targetModel?: string } | undefined)?.targetModel;
  });

  // D236 — the same one-hop-further walk, for the cut ladder itself. video-generate/route.ts
  // bills `totalOf(cuts)`, not this node's own `duration` param — a Kling node can sit at its
  // default `duration: 5` while a 12s ladder is connected, and the route generates and bills the
  // 12. The credit estimate below and the disabled-Generate check both need the ladder that will
  // actually be billed/checked, not the (possibly stale) param.
  const upstreamMultishotCuts = useCanvasStore((s) => {
    if (!multishotNodeId) return undefined;
    const multishotNode = s.nodes.find((n) => n.id === multishotNodeId);
    return (multishotNode?.data as { cuts?: MultishotCut[] } | undefined)?.cuts;
  });

  // D236 — the model THE CONNECTED PLAN was written for, read off its own `targetModel` stamp.
  // The multishot-prompt node's plan lives in the store as `data.parsed` (multishot-prompt-node.tsx
  // reads it the same way), so this is client state already loaded — no fetch is added.
  //
  //   undefined — no plan on that node yet, so there is nothing written to misread
  //   null       — a plan with no stamp, i.e. one written before the stamp existed: Gemini Omni
  //   string     — the stamp itself
  //
  // Distinguishing the first two matters: with no plan, the node's own `targetModel` is the honest
  // answer (it is what the next Generate will write with); with an unstamped plan it is NOT, and
  // falling back to it is precisely the bug — see resolve-prompt.ts.
  const connectedPlanTargetModel = useCanvasStore((s) => {
    if (!multishotPromptId) return undefined;
    const node = s.nodes.find((n) => n.id === multishotPromptId);
    const plan = (node?.data as { parsed?: MultishotPlan } | undefined)?.parsed;
    if (!plan || typeof plan !== "object" || !Array.isArray(plan.beats)) return undefined;
    return plan.targetModel ?? null;
  });

  // The one model id every multishot surface in this view reads: the picker's lock, its
  // restriction sentence, and the ladder legality check. Derived ONCE so the three cannot disagree
  // — and so all three say what the server's own guard (video-generate/route.ts) will say, since
  // that guard also resolves the plan's stamp.
  const isMultishotPromptConnected = multishotPromptId !== null;
  const effectiveMultishotModel =
    connectedPlanTargetModel !== undefined
      ? connectedPlanTargetModel
      : upstreamMultishotTargetModel;

  // D232/D236 — belt and braces, mirroring canvas-store's onConnect coercion: a node whose stored
  // modelId predates the connection would sit on a model the restricted picker no longer offers a
  // chip for, and doGenerate reads local `modelId` state directly.
  //
  // The model is the one the connected PLAN was written for, not a constant — the beats carry
  // that model's reference tokens and the ladder was built against its window.
  //
  // Local state: React's documented "adjust state during render" pattern rather than an effect —
  // setState setters called in the render body, gated so they fire once per divergence and
  // terminate immediately (coercing `modelId` flips the very condition being checked).
  //
  // PARAMS MIGRATE WITH THE MODEL, through the same `migrateVideoModelState` the operator's own
  // model change runs. Patching `modelId` alone left the params behind: an Omni node at
  // `resolution: "360p"` (Omni's draft tier) coerced to Kling — 720p/1080p/4k only — kept the
  // 360p, rendered a select holding an unlisted value, left Generate enabled, and posted it. The
  // route then rebuilt params from Kling's specs, took "360p" from the body, the price lookup
  // returned null, and the request died as a 500 AFTER inserting a generation row.
  //
  // D486 — "the model" is any model that reads the plan as written (Omni 1.1 and 1.2 share one), so
  // the node keeps its own choice when the plan runs on it and is coerced to the plan's model only
  // when it does not.
  const multishotModelIds = isMultishotPromptConnected
    ? multishotModelsSharingPlan(effectiveMultishotModel)
    : undefined;
  const multishotTargetModel = multishotModelIds
    ? multishotModelIds.includes(modelId)
      ? modelId
      : multishotModelIds[0]
    : undefined;
  // Not gated on `loadingConnected` (D430): the lane is known from the store, and this only sets
  // local state. Persisting still waits for the confirmed inputs (the effect below).
  if (
    editable &&
    multishotTargetModel !== undefined &&
    modelId !== multishotTargetModel
  ) {
    const migrated = migrateVideoModelState({
      videos,
      nextModelId: multishotTargetModel,
      previousModelId: modelId,
      currentParams: params,
      currentRoles: imageRolesProp,
      upstreamImages,
      // Never derived on this lane: D216's derivation reads an upstream SHOT node's beats, and
      // this lane's upstream is a Multishot node. The request's duration here is `totalOf(cuts)`,
      // which video-generate/route.ts sets server-side whatever this param says.
      derivedDuration: null,
    });
    setModelId(multishotTargetModel);
    setParams(migrated.params);
    setDurationIsDerived(false);
  }

  // Persisted state: mirrors the auto-assign-roles effect below it — an effect that calls only
  // `onPatch` (a prop callback, not a local setState setter) is the established safe shape in
  // this file. Fires once the render-phase fix above has already landed `modelId` AND `params` on
  // the target, so it persists the migrated params rather than recomputing them here (one
  // computation, one result — and no setState inside an effect).
  //
  // Roles are deliberately NOT patched here: `supportedImageRoles` / `effectiveImageRoles` below
  // already drop roles the current model cannot take, on every render, and `doGenerate` posts
  // those — so the coerced lane never sends a role the model rejects, and the existing
  // auto-assign effect persists the filled set on its own.
  useEffect(() => {
    if (loadingConnected || !editable) return;
    if (
      multishotTargetModel !== undefined &&
      modelId === multishotTargetModel &&
      modelIdProp !== multishotTargetModel
    ) {
      onPatch({ modelId: multishotTargetModel, params });
    }
  }, [loadingConnected, editable, modelId, modelIdProp, onPatch, multishotTargetModel, params]);

  // ── Data fetching ──────────────────────────────────────────────────────────

  // Re-read the versions into the cache; the seed block above and the mirror below pick the
  // result up. Best-effort: a failed refresh leaves the cached list on screen.
  const fetchVersions = useCallback(async () => {
    await refreshVersions().catch(() => undefined);
  }, [refreshVersions]);

  // Unlike the other focus views, this one mirrors the active version into the store whenever
  // the versions change — so the badge's status rides along here rather than at the restore
  // call site. Covers the first read, restore (which refetches) and the D179 live path at once:
  // the badge follows whichever version is active. TC-106. updateNodeData skips a patch that
  // changes nothing, so a refresh that finds the same active version writes nothing.
  //
  // Held while a read is in flight: a reopen renders the cached list while it re-checks, and
  // that list can predate a version finished while the view was closed — mirroring it would
  // put the older clip back on the card until the read lands.
  const versionsFetching = versionsQuery.isFetching;
  useEffect(() => {
    const data = versionsQuery.data;
    if (!open || !data || versionsFetching) return;
    const active = data.versions.find((v) => v.id === data.activeVersionId);
    onPatchRef.current({
      ...(active?.output ? { parsed: active.output } : {}),
      approvalStatus: active?.approvalStatus ?? "pending",
    });
  }, [open, versionsQuery.data, versionsFetching]);

  // D179: keep this panel live while it is open. Someone else approving, rejecting or
  // regenerating THIS node refreshes it in place — the decision thread, the status icons
  // and the rail badge all read from `versions`, so re-reading it re-syncs every one.
  useNodeVersionUpdates(nodeId, open, fetchVersions);

  // Unlike image-gen/prompt, this view's connected inputs are NOT read off the store —
  // the route walks persisted edges two levels up (node → video-prompt → video-gen),
  // so anything that rewires the canvas has to refetch to be seen here.
  // Promise-chain (not async/await) so the setState calls sit inside a .then callback —
  // react-hooks/set-state-in-effect reads an awaited setState as a synchronous one.
  // A failed read keeps the last known inputs (or none, on a first open) rather than answering
  // "nothing connected", which would prune every image role.
  const refreshUpstream = useCallback(
    () =>
      refreshUpstreamQuery()
        .then(() => undefined)
        .catch(() => undefined),
    [refreshUpstreamQuery],
  );

  // Wiring only writes the edge into the client store. Autosave persists it on a 600ms debounce,
  // so refetching straight away would race the save and read pre-change state — flush first,
  // exactly as the gallery drawer and reference picker do after connectNodes.
  //
  // D482 — only the latest rewire reads. An earlier one finishing its flush cannot yet see the wire
  // added after it, and its answer would take that row off the list until the later read landed.
  // The same goes for `loadingConnected`: it clears once, when the latest read has confirmed.
  const rewireRef = useRef(0);
  const persistThenRefresh = useCallback(async () => {
    const rewire = ++rewireRef.current;
    try {
      await flushAutosave();
    } catch (err) {
      console.error("[video-gen] autosave flush failed:", err);
    }
    if (rewire !== rewireRef.current) return;
    await refreshUpstream();
    if (rewire !== rewireRef.current) return;
    setLoadingConnected(false);
    setPendingInputs([]);
  }, [flushAutosave, refreshUpstream]);

  // D482 — an input shows the moment it is picked: as its row when the canvas already knows its
  // image, as a loading row when only the server can expand it. Either way `loadingConnected` holds
  // the role writes and Generate until the read confirms, so this row is only ever shown.
  const onConnected = useCallback(
    (sourceId: string) => {
      const source = focusStoreApi.getState().nodes.find((n) => n.id === sourceId);
      if (!source) return;
      const data = source.data as Record<string, unknown>;
      const image = upstreamImageOf({ nodeId: source.id, type: source.type ?? "", data, activeOutput: data.parsed });
      setLoadingConnected(true);
      if (image) addToUpstream(image);
      else setPendingInputs((prev) => [...prev, { id: source.id, label: nodeLabel({ id: source.id, type: source.type, data }).name }]);
      void persistThenRefresh();
    },
    [focusStoreApi, addToUpstream, persistThenRefresh],
  );

  // Unwire an input added by mistake. The role goes with the edge: read-time pruning already
  // keeps the tally honest, but leaving the entry behind grows a tail of ids in the stored
  // imageRoles that point at nothing. Runs only after a REAL disconnect — an image that reaches
  // this node through its prompt node has no edge here, and useRailDisconnect says so instead.
  const onDisconnected = useCallback(
    (sourceId: string) => {
      const nextRoles = Object.fromEntries(
        Object.entries(imageRolesProp).filter(([id]) => id !== sourceId),
      );
      // onPatch directly, not onPatchRef — that ref exists to break an effect dep cycle, and
      // this only ever runs from a click, so reading it during render is both unnecessary
      // and something the React compiler rejects.
      onPatch({ imageRoles: nextRoles });
      // YUV-294 — off the list now; the flush and re-read below confirm it.
      dropFromUpstream(sourceId);
      if (selected === sourceId) setSelected("video");
      void persistThenRefresh();
    },
    [imageRolesProp, onPatch, selected, persistThenRefresh, dropFromUpstream],
  );
  const { removeFor } = useRailDisconnect(nodeId, onDisconnected);

  // Load the connected inputs when the focus view opens.
  useEffect(() => {
    if (!open) return;
    // Versions arrive through the shared cache (useNodeVersions above), not a fetch here.
    // persistThenRefresh, not refreshUpstream: a node reached straight from the guided
    // "Create video generation" button exists only in the client store at this point, and the
    // upstream-images route walks PERSISTED edges — so fetching first beat autosave's 600ms
    // debounce and the Connected rail came up empty until a close-and-reopen. The flush is
    // covered by the same `loadingConnected` skeleton as the fetch behind it, so the sheet
    // still opens instantly and the wait reads as loading rather than as "nothing connected".
    void persistThenRefresh();
  }, [open, persistThenRefresh]);

  // Refresh versions when a generation finishes (isGenerating transitions true → false)
  const wasGeneratingRef = useRef(false);
  useEffect(() => {
    if (wasGeneratingRef.current && !isGenerating && open) {
      fetchVersions();
    }
    wasGeneratingRef.current = isGenerating;
  }, [isGenerating, open, fetchVersions]);

  // D170: the maker's mirror of ?review=1 landing a reviewer on the node. Fire-and-forget
  // — the server no-ops for anyone who isn't the version's own maker, or when there's
  // nothing to mark, so this is safe to call unconditionally whenever this focus view is
  // showing an approved active version.
  useEffect(() => {
    if (!open || !activeVersionId || approvalStatus !== "approved") return;
    void markVersionApprovalSeenAction(activeVersionId).catch(() => {
      /* best-effort */
    });
  }, [open, activeVersionId, approvalStatus]);

  // ── Handlers ───────────────────────────────────────────────────────────────

  function handleModelChange(nextModelId: string) {
    // `paramsProp == null` is the one clean "not already set" signal this node has: every later
    // patch (this one included) writes the WHOLE params object, so from the next render on
    // `duration` reads as "set" whether it came from the operator or from this same derivation —
    // smartMergeVideoParams then carries it forward untouched, which is exactly what keeps an
    // operator's own edit from ever being overwritten.
    const migrated = migrateVideoModelState({
      videos,
      nextModelId,
      previousModelId: modelId,
      currentParams: params,
      currentRoles: imageRolesProp,
      upstreamImages,
      derivedDuration: paramsProp == null ? derivedDuration : null,
    });

    setModelId(nextModelId);
    setDurationIsDerived(migrated.durationIsDerived);
    setParams(migrated.params);
    onPatch({
      modelId: nextModelId,
      params: migrated.params,
      imageRoles: migrated.imageRoles,
      retiredModelId: undefined,
    });
  }

  function handleParamChange(name: string, value: unknown) {
    const updated = { ...params, [name]: value };
    setParams(updated);
    onPatch({ params: updated });
    // D216 — the operator's own edit always wins: touching duration directly retires the
    // derived-default label immediately, rather than leaving it captioning a value they chose.
    if (name === "duration") {
      setDurationIsDerived(false);
    }
  }

  function handleRoleChange(imageId: string, newRole: ImageRole) {
    const updated = { ...imageRolesProp };

    // Toggle: clicking the role an image already plays turns it off (D308). Stored as "off", not
    // deleted: a deleted role read as unassigned, and the default fill put it straight back.
    if (effectiveImageRoles[imageId] === newRole) {
      const next = { ...imageRolesProp, [imageId]: "off" as const };
      onPatch({ imageRoles: next });
      return;
    }

    // Crossing the frames/references divide on a model that forbids the combination. This used
    // to open a confirm dialog — a modal stacked on the focus view's own sheet, asking about
    // something the operator can simply see happen and click again to undo. The spine states the
    // either/or up front instead, so the switch just happens: clear the other side, apply.
    const isFrameRole = newRole === "start_frame" || newRole === "end_frame";
    if (isFrameRole && constraints.disableFrameInputs) {
      for (const [id, r] of Object.entries(updated)) {
        if (r === "reference") delete updated[id];
      }
    }
    if (newRole === "reference" && constraints.disableRefs) {
      for (const [id, r] of Object.entries(updated)) {
        if (r === "start_frame" || r === "end_frame") delete updated[id];
      }
    }

    // Start and end are singletons, so assigning one displaces whoever held it. This used to ask
    // first; it no longer does. Nothing is destroyed — the incumbent becomes a reference where
    // the model has slots, otherwise it simply goes unassigned — and it is undone by clicking the
    // role again. A confirm on a reversible, single-click action is friction, not safety.
    if (newRole === "start_frame" || newRole === "end_frame") {
      const incumbentId = Object.entries(updated).find(
        ([id, r]) => id !== imageId && r === newRole,
      )?.[0];
      if (incumbentId) {
        if (imageInputs.maxReferenceImages > 0) {
          updated[incumbentId] = "reference";
        } else {
          delete updated[incumbentId];
        }
      }
    }

    updated[imageId] = newRole;
    commitRoleChange(updated);
  }

  function commitRoleChange(next: Record<string, ImageRole>) {
    // Demoting a displaced frame to "reference" can itself create the frames+refs combination
    // some models forbid, so reconcile before persisting rather than relying on the read-time
    // pass to hide it.
    const updated = reconcileRolesWithRules(currentModel?.rules, next, params);
    const nextConstraints = evaluateConstraints(
      currentModel?.rules,
      buildConstraintState(updated, params),
    );
    const lockedEntries = Object.entries(nextConstraints.lockedParams);
    const changedLocked = lockedEntries.some(([k, v]) => params[k] !== v);
    if (changedLocked) {
      const nextParams = { ...params, ...nextConstraints.lockedParams };
      setParams(nextParams);
      onPatch({ imageRoles: updated, params: nextParams });
    } else {
      onPatch({ imageRoles: updated });
    }
  }

  function handleReset() {
    onPatch({ imageRoles: {} });
  }

  async function handleGenerate() {
    // C0: whatever the model's rules forbid — button should be disabled, but guard anyway. This
    // used to be a hardcoded "Kling needs a start frame" check; D101 made that false for O1, which
    // generates from references alone, so the question is asked of the rules instead.
    //
    // D236 — `disableGenerate` also covers an illegal multishot ladder (checkLadder), not just
    // the rules engine's `constraints.disableGenerate`. Same belt-and-braces reasoning: the
    // button should already be disabled, guard anyway.
    if (disableGenerate) return;

    // C2: images connected but none assigned (non-Kling providers)
    if (upstreamImages.length > 0 && Object.keys(effectiveImageRoles).length === 0) {
      setPendingDialog({ type: "no-roles" });
      return;
    }

    // D95: a missing end frame no longer interrupts. The preference for a start+end pair is
    // expressed by the shot spine's empty slot at rest, not by a confirm dialog on the way out.
    await doGenerate();
  }

  async function doGenerate() {
    setGenerating(true);
    setLastError(null);
    try {
      await videoGenApi.startGeneration(nodeId, {
        modelId,
        // D98: post the reconciled values, never the possibly-stale `params` state.
        params: effectiveParams,
        // D308 — the stored roles, "off" included; the server runs the same selectReferences.
        imageRoles: supportedImageRoles,
      });
      // 202 Accepted — the canvas's generations feed clears isGenerating when the job's row arrives
    } catch (e) {
      setGenerating(false);
      const msg =
        e instanceof VideoGenApiError && e.status === 402
          ? creditRefusalMessage(e.message)
          : e instanceof Error
            ? e.message
            : "Generation failed";
      setLastError(msg);
      toast.error(msg, { duration: 6000 });
    }
  }

  // R10.1 — matches image-gen-focus-view's saveApproval exactly.
  async function saveApproval(status: ApprovalStatus, note: string | null) {
    if (!activeVersionId) return;
    setApprovalSaving(true);
    try {
      // D241/D242: the frame stills + painted regions ride along with the rejection
      // they belong to, D248: bounds included so stored pins land on their regions.
      const annotations =
        status === "changes_requested" && reviewDrafts.drafts.length > 0
          ? reviewDrafts.drafts
          : undefined;
      const result = await setVersionApprovalAction(activeVersionId, {
        status,
        note,
        annotations,
      });
      // A refusal comes back as data so its message survives production builds (BUG-003).
      // Drafts are kept, so fixing the problem and retrying is lossless.
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      reviewDrafts.clear();
      setReviewAnnotating(false);
      setCapturedFrame(null);
      setPendingBounds(null);
      setApprovalStatus(status);
      setApprovalNote(note ?? "");
      // Push into the store so the on-canvas badge refreshes immediately — without this
      // the badge stays stale until a full reload re-hydrates from the DB.
      onPatch({ approvalStatus: status });
      // Re-read the versions list: it is the ONLY source of the History panel's decision
      // thread, its status icons, and the reviewer name/time on the approval readout.
      // Without this the reviewer's own decision is invisible on the very screen they
      // made it on until they reopen the focus view (D173).
      await fetchVersions();
    } catch (e) {
      // Surface the server's message, not a fixed string: after D166 the realistic
      // failures are "you are not permitted…" and "a note is required…", both of which
      // the reviewer needs to actually read.
      toast.error(e instanceof Error ? e.message : "Failed to save approval");
    } finally {
      setApprovalSaving(false);
    }
  }

  /**
   * Put the node back into the state that produced this version — its model and its params,
   * not only its video (YUV-295).
   *
   * Restoring used to write `parsed` alone, so v1's clip sat under whatever model and duration
   * happened to be set, and the very next Generate silently used those instead of the ones the
   * operator had just chosen to go back to.
   *
   * The version's params are read back through the restored model's own specs
   * (paramsForRestore), which drops the pipeline's `durationSeconds` bookkeeping and fills any
   * param the version predates with that model's default. A version whose model the client no
   * longer knows restores the video alone and says so — writing params that belong to no model
   * would leave the node unable to generate.
   */
  async function handleRestoreVersion(versionId: string) {
    setRestoring(true);
    // One toast for the whole gesture: the same id is handed to the success/error call below,
    // so sonner swaps this spinner in place rather than stacking a second toast under it.
    // Restore is two round trips (the POST, then the version refetch) — long enough that a
    // silent wait reads as a dead click.
    const toastId = toast.loading("Restoring version…");
    try {
      const { output, modelUsed, paramsUsed, edited } = await videoGenApi.restoreVersion(nodeId, versionId);
      // D461/D565 — a version made on a model no longer offered (retired, or hidden and not this
      // node's own) brings back its video, not its model.
      // D483 — so does an edited version: Omni and a defaulted resolution are not the node's settings.
      const restoredParams = !edited && modelUsed && videos.isOffered(modelUsed, modelId)
        ? paramsForRestore(videos.get(modelUsed)!.params, paramsUsed)
        : null;
      if (modelUsed && restoredParams) {
        setModelId(modelUsed);
        setParams(restoredParams);
        // D216 — a restored version is an authoritative recorded snapshot, not a fresh
        // derivation, so its duration is never labelled "derived from this shot".
        setDurationIsDerived(false);
        onPatch({
          parsed: output,
          modelId: modelUsed,
          params: restoredParams,
          ...(modelUsed !== modelId ? { retiredModelId: undefined } : {}),
        });
      } else {
        onPatch({ parsed: output });
      }
      setActiveVersionId(versionId);
      await fetchVersions();
      toast.success(
        restoredParams
          ? "Version restored — model and settings applied"
          : edited
            ? "Video restored — the node keeps its current settings"
            : "Video restored — its settings are no longer available",
        { id: toastId },
      );
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Restore failed", { id: toastId });
    } finally {
      setRestoring(false);
    }
  }

  // ── Derived state ──────────────────────────────────────────────────────────

  const imageInputs = videos.get(modelId)?.imageInputs ?? {
    startFrame: true,
    endFrame: false,
    maxReferenceImages: 0,
  };

  // Roles are keyed by upstream node id and persist on the video node, so an id outlives its
  // edge: disconnect or delete the node and the entry stays behind. A ghost entry inflates the
  // spine tally past the connected count and would be posted as an input that no longer exists,
  // so the connected set — not the roles map — is the authority on what counts.
  //
  // Only while `loadingConnected` is false: an empty `upstreamImages` mid-fetch means "not known
  // yet", not "nothing connected", and pruning against it would blank every role for a frame
  // (and let a click in that window persist the blank).
  const connectedImageIds = new Set(upstreamImages.map((img) => img.id));

  // An attached image IS an input: fill in a role for every connected image that has none, using
  // the same rule the server applies. Persisted, not merely displayed — the constraint state below
  // is computed from these roles, and a client that showed a default it never saved was exactly
  // the divergence that let Generate run on a state the request would then reject.
  // D308 — only on a model that takes no references: there the default is a start frame, which
  // must be stored. On a model that takes references, unassigned images are placed by
  // selectReferences (below, and identically on the server) — saving "reference" on all of them
  // used to put a node over the model's cap.
  useEffect(() => {
    if (loadingConnected || upstreamImages.length === 0) return;
    if (imageInputs.maxReferenceImages > 0) return;
    const filled = autoAssignImageRoles(
      upstreamImages.map((img) => ({ nodeId: img.id, url: img.imageUrl, type: img.type })),
      imageRolesProp,
      // Both flags must match the server's (video-generate/route.ts) exactly. The comment above
      // records why: a client that defaults differently from the server evaluates its constraints
      // against roles the request will not use, and Generate then runs on a state the server
      // rejects.
      {
        supportsStartFrame: imageInputs.startFrame,
        supportsReferences: imageInputs.maxReferenceImages > 0,
      },
    );
    if (Object.keys(filled).length !== Object.keys(imageRolesProp).length) {
      onPatch({ imageRoles: filled });
    }
  }, [
    loadingConnected,
    upstreamImages,
    imageRolesProp,
    imageInputs.startFrame,
    imageInputs.maxReferenceImages,
    onPatch,
  ]);

  // Also filter out roles that are invalid for the current model — handles the timing gap
  // between setModelId (local, immediate) and imageRolesProp update (from parent, async).
  const supportedImageRoles = Object.fromEntries(
    Object.entries(imageRolesProp).filter(([id, role]) => {
      if (!loadingConnected && !connectedImageIds.has(id)) return false;
      if (role === "reference" && imageInputs.maxReferenceImages === 0) return false;
      if (role === "end_frame" && !imageInputs.endFrame) return false;
      if (role === "start_frame" && !imageInputs.startFrame) return false;
      return true;
    }),
  ) as Record<string, ImageRole>;

  const currentModel = videos.specOrDefault(modelId);

  // D428 — the reference cap for the frames actually set (Omni: fewer references with frames).
  // Everything that shows or enforces the cap reads this, the same number the route uses.
  const referenceCap = referenceCapFor(imageInputs, framesIn(supportedImageRoles));
  const cappedImageInputs = { ...imageInputs, maxReferenceImages: referenceCap };

  // Capability is not the same as legality: a model can accept frames AND references and still
  // have a rule forbidding them together. Reconciling here (rather than only on model change)
  // also heals nodes already persisted in the contradictory state, which would otherwise stay
  // stuck failing at generate with no way for the operator to see why.
  // D308 — which references go, by the rule the server applies: the stored choices, then the
  // avatar's front, cited images, the avatar's sheet and the rest within the cap.
  const referenceSelection = selectReferences({
    images: upstreamImages.map((img) => ({ id: img.id })),
    roles: supportedImageRoles,
    cap: referenceCap,
    modelLabel: currentModel?.label ?? modelId,
    citedIds: new Set(promptNode?.citedIds ?? []),
    avatarFrontId: promptNode?.avatarFrontId ?? null,
    avatarSheetId: promptNode?.avatarSheetId ?? null,
    assetMainIds: new Set(promptNode?.assetMainIds ?? []),
    assetAngleIds: new Set(promptNode?.assetAngleIds ?? []),
    storyboardIds: new Set(promptNode?.storyboardIds ?? []),
    framesExcludeReferences: areFramesAndRefsExclusive(currentModel?.rules),
    unusable: unusableReferences(upstreamImages.map((img) => img.id), { provider: currentModel?.provider }),
  });
  const leftOutReason = new Map(referenceSelection.leftOut.map((l) => [l.id, l.reason]));
  // The roles as the request will use them: stored frames, plus "reference" on what is sent.
  const selectedRoles: Record<string, ImageRole> = Object.fromEntries([
    ...Object.entries(supportedImageRoles).filter(([, r]) => r === "start_frame" || r === "end_frame"),
    ...referenceSelection.sent.map((id) => [id, "reference" as const]),
  ]);
  const effectiveImageRoles = reconcileRolesWithRules(
    currentModel?.rules,
    selectedRoles,
    params,
  );
  const constraintState = buildConstraintState(
    effectiveImageRoles,
    params,
  );
  const constraints = evaluateConstraints(currentModel?.rules, constraintState);

  // No toasts for locked params or dropped roles. Switching model could fire several at once
  // (one per dropped role, one per newly-locked param) for state that is already on screen and
  // stays there: ActiveRulesCard lists every active reason persistently, and the params panel
  // renders locked controls as locked. A toast per change was duplicating a permanent display
  // with a transient one, which is noise rather than feedback.

  // D98: locked values are authoritative, not a display substitution. Derived at render rather
  // than synchronised through an effect — there is no divergence to sync if every read goes
  // through the same merge. Previously the panel displayed a locked 8 while `params` kept 6 and
  // doGenerate posted the 6, which caused 11 observed generation failures.
  const effectiveParams = reconcileLockedParams(params, constraints.lockedParams) ?? params;

  // Pre-generation credit estimate. Reads effectiveParams, NOT params — for the same reason
  // doGenerate does. A rule can pin duration to 8s while `params.duration` still holds the 6 the
  // operator last picked, and estimating off the stale 6 would quote one price and bill another.
  //
  // D236 — the multishot lane is the ONE exception to "read effectiveParams": video-generate/
  // route.ts overwrites `resolvedParams.duration` with `totalOf(cuts)` on that lane, so the
  // node's own `duration` param is never what gets billed there. A Kling node can sit at its
  // default `duration: 5` while a 12s ladder is connected; quoting off the param would repeat
  // exactly the stale-price bug this comment already warns about, one lane over. Falls back to
  // the param-based read when the ladder isn't available yet (e.g. still loading).
  const ladderDuration =
    isMultishotPromptConnected && upstreamMultishotCuts ? totalOf(upstreamMultishotCuts) : undefined;
  const durationSeconds =
    ladderDuration ?? Number(effectiveParams.seconds ?? effectiveParams.duration ?? 0);
  // D429 — so the panel says the same: on this lane Duration is shown read-only, with where it
  // comes from. It used to stay an editable slider the route ignored, and 16 of 60 staging clips
  // ran at a length other than the one on screen.
  const shotCount = upstreamMultishotCuts?.length ?? 0;
  const ladderDurationNote =
    shotCount === 1
      ? "Set by the one shot on the Multishot node."
      : `Adds up the ${shotCount} shots on the Multishot node.`;
  // D431 — the duration chip opens that node (this view closes; the store's focus signal opens
  // the other, as the Generation Tray does), so the (i) says where a change is made.
  function openMultishotNode() {
    if (!multishotNodeId) return;
    onOpenChange(false);
    focusStoreApi.getState().setFocusedNodeId(multishotNodeId);
  }
  const audioEnabled = isVideoAudioEnabled(effectiveParams.audio);
  const resolution = asResolutionString(effectiveParams.resolution);
  // D551 — the same estimate the route reserves: Omni's images and thinking included.
  // D557 — priced from the model's row in the session's catalog; a spinner until it arrives.
  const { price: modelPrice, loading: priceLoading } = useModelPrice(modelId);
  const videoCostEstimateUsd = modelPrice
    ? videoEstimateUsd(modelPrice, { durationSeconds, audioEnabled, resolution, images: Object.keys(effectiveImageRoles).length })
    : null;
  const creditSettings = useCreditSettings();
  const estimatedCredits = videoCostEstimateUsd === null || !creditSettings ? null : creditsFromUsd(videoCostEstimateUsd, creditSettings);

  // D236 — Video Gen's own disabled-Generate check for an illegal ladder. checkLadder's doc
  // comment (multishot-models.ts) has always claimed its reason "is shown verbatim on ... Video
  // Gen's disabled Generate", but there was no call site here: a 14s Kling ladder switched to
  // Omni let the operator click Generate and pay for a 400 from the server backstop instead of
  // seeing the button disabled. Reuses the cuts already read above; only evaluated on the
  // multishot lane, so the non-multishot lane's constraints are untouched. `constraints`
  // (evaluateConstraints, above) takes precedence when it already disables Generate, so the two
  // checks don't fight over which reason wins.
  const ladderCheck =
    isMultishotPromptConnected && upstreamMultishotCuts
      // Against the model chosen, not the plan's: a 14s Omni 1.2 plan switched to 1.1 must say so.
      ? checkLadder(upstreamMultishotCuts, multishotCapabilityFor(multishotTargetModel ?? effectiveMultishotModel))
      : null;
  // D299 — models a face in the shot rules out (any of them, D686); a node already on one can't
  // generate with it.
  const presenterUnavailable: Record<string, string> | undefined = inShotAvatars.length > 0
    ? Object.assign({}, ...inShotAvatars.map((a) => unavailableModelsFor(videos, a)))
    : undefined;
  const presenterBlock = presenterUnavailable?.[modelId];
  const presenterNotes = presenterAvatar
    ? presenterVideoNotes({
        avatar: presenterAvatar,
        provider: currentModel?.provider,
        hasStartFrame: Object.values(effectiveImageRoles).includes("start_frame"),
      })
    : [];
  const presenterVoiceId = presenterAvatar ? presenterDefaultVoiceId(presenterAvatar) : null;
  // D308 — references saved beyond the cap (a node from before, or a model switch): the server
  // refuses them rather than cutting, so Generate says so first, in the same words.
  const overCapReason = referenceSelection.overCap > 0
    ? `${currentModel?.label ?? modelId} takes ${referenceCap} references; ${referenceCap + referenceSelection.overCap} are selected. Turn some off.`
    : null;
  // `loadingConnected`: the inputs on screen may be the cached copy, not yet confirmed by this
  // open's re-read — never generate (and post roles) from those.
  // D390 — a clip in the Editor's reel can't generate; the reason replaces the action.
  // Generate needs a written prompt. Said here, with a way to it, rather than as an error after the
  // click: an unwritten prompt used to fail with "no connected node" while the wire was right there.
  const promptGap = loadingConnected
    ? null
    : !promptNode
      ? NO_PROMPT_NODE_MESSAGE
      : promptNode.text === null
        ? UNWRITTEN_PROMPT_MESSAGE[promptNode.type === "video-prompt" ? "video-prompt" : "multishot-prompt"]
        : null;
  function openPromptNode() {
    if (!promptNode) return;
    onOpenChange(false);
    focusStoreApi.getState().setFocusedNodeId(promptNode.id);
  }
  const disableGenerate =
    Boolean(lockReason) ||
    loadingConnected ||
    priceLoading ||
    Boolean(promptGap) ||
    constraints.disableGenerate || Boolean(ladderCheck && !ladderCheck.ok) || Boolean(presenterBlock) || Boolean(overCapReason);
  const disableGenerateReason = lockReason
    ? lockReason
    : loadingConnected
    ? "Loading connected inputs…"
    : priceLoading
    ? "Working out the cost…"
    : promptGap
    ? promptGap
    : constraints.disableGenerate
    ? constraints.disableGenerateReason
    : ladderCheck && !ladderCheck.ok
      ? ladderCheck.reason
      : presenterBlock
        ? presenterBlock
        : overCapReason ?? constraints.disableGenerateReason;

  // D95: the duration label the current combination actually yields — read off the model's own
  // param spec so it stays correct when a spec changes (e.g. O1's 5/10 select), but a rule-locked
  // value overrides the menu. Veo pins 8s the moment a reference image is used, and the spine
  // advertising "4 or 6 or 8s" contradicted the greyed-out 4 and 6 in the panel below it.
  const durationSpec = currentModel?.params.find((p) => p.name === "duration");
  const lockedDuration = constraints.lockedParams.duration;

  const spineModel = describeShotSpine({
    imageInputs: cappedImageInputs,
    hasStartFrame: Object.values(effectiveImageRoles).includes("start_frame"),
    hasEndFrame: Object.values(effectiveImageRoles).includes("end_frame"),
    referenceCount: Object.values(effectiveImageRoles).filter((r) => r === "reference").length,
    durationLabel: describeDurationLabel(durationSpec, lockedDuration ?? ladderDuration),
    framesRefsExclusive: areFramesAndRefsExclusive(currentModel?.rules),
    durationLockReason:
      lockedDuration !== undefined
        ? constraints.lockedParamReasons.duration
        : ladderDuration !== undefined
          ? ladderDurationNote
          : undefined,
  });

  // A voice change or an edit keeps showing the video it is working on, veiled (like Image Gen's
  // edit); only a fresh video gets the empty-frame skeleton.
  const mode: "skeleton" | "result" | "empty" = isGenerating && !((isChangingVoice || isEditingVideo) && videoUrl)
    ? "skeleton"
    : videoUrl
      ? "result"
      : "empty";

  // The version the node currently shows — what "Sent to model" reports on, matching the prompt
  // focus views. Undefined until the versions fetch lands, or on a node that never generated.
  const activeVersion = versions.find((v) => v.id === activeVersionId);
  const activeVoice = readVoiceMeta(activeVersion?.paramsUsed?.voice);
  const labelById = versionLabelsById(versions);
  // D433 — an older take is on screen only while History (where it was picked) or Sent to model
  // (what it sent) is open; any other pane acts on the active take, so it shows that one.
  // Adjust-during-render, guarded: it settles in one pass.
  if (viewing.isViewingOther && selected !== "history" && selected !== "request") {
    viewing.backToActive();
  }
  const viewed = viewing.viewed;
  const viewedLabel = viewed ? labelById.get(viewed.id) ?? "" : "";
  const activeLabel = activeVersionId ? labelById.get(activeVersionId) ?? null : null;
  const shownVideoUrl = viewing.isViewingOther ? viewed?.output ?? null : videoUrl;
  const playerRatio =
    (playerShape && playerShape.url === shownVideoUrl ? playerShape.ratio : null) ??
    parseAspectRatio(viewed?.paramsUsed?.aspect_ratio) ??
    parseAspectRatio(params.aspect_ratio) ??
    9 / 16;
  // D432 — the take on screen fades in over the generating placeholder once its first frame can
  // be drawn, instead of a black box while it downloads.
  const { ready: playerReady, onReady: onPlayerReady, measure: measurePlayerFrame } = useMediaReady(shownVideoUrl);
  const playerFade = cn("h-full max-w-full rounded-xl border border-border bg-muted/20", MEDIA_FADE_CLASS, !playerReady && "opacity-0");
  const playerLoading = !playerReady && (
    <div aria-hidden className="absolute inset-0 animate-pulse rounded-xl bg-muted-foreground/15" />
  );
  const measurePlayer = (e: SyntheticEvent<HTMLVideoElement>) => {
    const { videoWidth, videoHeight } = e.currentTarget;
    if (videoWidth > 0 && videoHeight > 0 && shownVideoUrl) setPlayerShape({ url: shownVideoUrl, ratio: videoWidth / videoHeight });
  };

  // D244 read path: the standing change request on the active version and its stored
  // frame annotations — derived from the versions list the history panel already has.
  // Only a request still in force counts: the marker strip and the player overlay read
  // `reviewAnnotations` directly, so an older request found in the log kept its pins on
  // screen after approval (BUG-001).
  const latestChangeRequest = standingChangeRequest(approvalStatus, activeVersion?.decisions);
  const reviewAnnotations = latestChangeRequest?.annotations ?? [];
  const showStoredAnnotations = reviewAnnotations.length > 0;
  // The marker strip mirrors whichever set is live: your unsent drafts while composing,
  // the sent ones otherwise. Native controls can't be overlaid deterministically, so the
  // strip is its own row above the player.
  const markerTimecodes = [
    ...new Set(
      (reviewAnnotating ? reviewDrafts.drafts : reviewAnnotations)
        .map((a) => a.timecodeMs)
        .filter((ms): ms is number => ms !== null),
    ),
  ].sort((a, b) => a - b);
  const openGroup =
    openTimecode === null
      ? []
      : reviewAnnotations.filter((a) => a.timecodeMs === openTimecode);

  function seekTo(ms: number) {
    const v = videoRef.current;
    if (!v) return;
    v.currentTime = ms / 1000;
    v.pause();
  }

  // ── Rail: connected items + selection (mirrors image-gen-focus-view) ─────────
  const connectedItems: { id: string; type: "prompt" | "image"; label: string; asset?: UpstreamImage["asset"] }[] = [
    ...(promptNode ? [{ id: promptNode.id, type: "prompt" as const, label: "Motion prompt" }] : []),
    ...upstreamImages.map((img) => ({
      id: img.id,
      type: "image" as const,
      label: img.filename || "Image",
      asset: img.asset,
    })),
  ];
  const connectedCount = connectedItems.length + pendingInputs.length;
  // Anything not a fixed section is a connected node's id. Kept as a named set because it is a
  // deny-list: a section missing from it falls through to the connected-node branch and renders
  // "This input has no preview yet." underneath itself — which is what "request" did on arrival.
  const isNodeSelected = !FIXED_SECTIONS.includes(selected);
  const selectedDetailItem = isNodeSelected
    ? connectedItems.find((c) => c.id === selected) ?? null
    : null;

  // D216 — the upstream Shot's own script, walked up the graph, so `duration` can default to
  // the sum of ITS beats rather than the model spec's flat number.
  const upstreamShotScript = useCanvasStore((s) => {
    const seen = new Set<string>();
    const walk = (id: string, depth: number): ReelScript | null => {
      if (depth > 2 || seen.has(id)) return null;
      seen.add(id);
      for (const e of s.edges.filter((e) => e.target === id)) {
        const source = s.nodes.find((n) => n.id === e.source);
        if (!source) continue;
        if (source.type === "shot") return (source.data as { script?: ReelScript }).script ?? null;
        const found = walk(e.source, depth + 1);
        if (found) return found;
      }
      return null;
    };
    return walk(nodeId, 0);
  });
  const derivedDuration = deriveShotDuration(upstreamShotScript);

  // ── Render ─────────────────────────────────────────────────────────────────

  return (
    <NodeFocusSheet open={open} onOpenChange={onOpenChange}>
      <NodeFocusSheetContent
        className="gap-0 overflow-hidden rounded-t-2xl bg-background data-[side=bottom]:h-[92vh]"
      >
        {/* Header */}
        <div className="shrink-0 border-b">
          <div className="mx-auto w-full max-w-7xl px-6 pb-5 pt-3">
            <Button
              type="button"
              variant="ghost"
              onClick={() => onOpenChange(false)}
              className="h-auto gap-1.5 border-0 p-0 text-muted-foreground transition-colors hover:bg-transparent hover:text-foreground"
            >
              <ArrowLeft className="size-4" strokeWidth={1.5} /> Back to canvas
            </Button>
            <header className="mt-4 flex items-start justify-between gap-4">
              <div>
                <SheetTitle className="p-0 font-display text-3xl font-semibold tracking-tight">
                  <EditableField
                    value={title || ""}
                    onCommit={(t) => onPatch({ title: normalizeTitle(t) })}
                    placeholder="Video generation"
                    className="font-display text-3xl font-semibold tracking-tight"
                  />
                </SheetTitle>
              </div>
              <div className="flex shrink-0 flex-col items-end gap-2">
                <div className="flex items-center gap-2">
                  {/* Usage popover needs versions, which are still loading right after the
                      sheet opens — reserve its space with a skeleton instead of popping it
                      in once the fetch resolves. */}
                  {loadingVersions ? (
                    <Skeleton className="h-8 w-20 rounded-md" />
                  ) : (
                    /* Always rendered once loaded — pre-generation it reads "0 credits used". */
                    <VideoGenUsagePopover
                      versions={versions}
                      nodeId={nodeId}
                      upstreamNodeIds={[
                        ...(promptNode ? [promptNode.id] : []),
                        ...upstreamImages.map((u) => u.id),
                      ]}
                    />
                  )}
                </div>
                {lastError && !isGenerating && (
                  <div className="mt-1">
                    <GenerationErrorBadge error={lastError} />
                  </div>
                )}
              </div>
            </header>
          </div>
        </div>

        {/* Body: rail + detail pane (nav | options | output) — mirrors image-gen-focus-view */}
        <div className="mx-auto flex w-full max-w-7xl min-h-0 flex-1 overflow-hidden">
          {/* Rail */}
          {/* D433 — narrower below xl, so a laptop's two working columns get the room. */}
          <nav className="flex w-44 shrink-0 flex-col gap-0.5 overflow-y-auto border-r border-border px-3 py-4 xl:w-56">
            <RailItem
              icon={<Clapperboard className="size-4 text-primary" />}
              label="Video"
              active={selected === "video"}
              onClick={() => setSelected("video")}
            />

            <div className="flex items-center justify-between px-2.5 pb-1 pt-3">
              <span className="text-[0.65rem] font-semibold uppercase tracking-wider text-muted-foreground/70">
                Connected · {connectedCount}
              </span>
              <AddConnection
                targetId={nodeId}
                targetType="video-gen"
                connectedIds={[...connectedItems.map((c) => c.id), ...pendingInputs.map((p) => p.id)]}
                onConnected={onConnected}
              />
            </div>
            {showConnectedSkeleton ? (
              <div className="space-y-1.5 px-1 pt-1">
                {Array.from({ length: 2 }).map((_, i) => (
                  <div key={i} className="h-7 animate-pulse rounded-md bg-muted-foreground/15" />
                ))}
              </div>
            ) : connectedCount === 0 ? (
              <p className="px-2.5 text-xs text-muted-foreground">No inputs connected.</p>
            ) : (
              <>
              {connectedItems.map((c) => {
                const role = c.type === "image" ? effectiveImageRoles[c.id] : undefined;
                const outReason = c.type === "image" ? leftOutReason.get(c.id) : undefined;
                // D450 — a script's picture is unwired at its node (an angle is no node of its own).
                const remove = editable ? removeFor(c.asset?.nodeId ?? c.id, c.label) : null;
                return (
                  <RailItem
                    key={c.id}
                    icon={
                      c.type === "prompt" ? (
                        <PencilLine className="size-4 text-primary" strokeWidth={1.5} />
                      ) : c.asset?.kind === "product" ? (
                        <Package className="size-4 text-primary" strokeWidth={1.5} />
                      ) : c.asset?.kind === "location" ? (
                        <MapPin className="size-4 text-primary" strokeWidth={1.5} />
                      ) : (
                        <ImageIcon className="size-4 text-primary" strokeWidth={1.5} />
                      )
                    }
                    label={c.label}
                    active={selected === c.id}
                    onClick={() => setSelected(c.id)}
                    badge={
                      outReason ? (
                        <span title={outReason} className="shrink-0 rounded-full border border-dashed border-border px-1.5 py-0.5 text-[0.6rem] font-semibold text-muted-foreground">
                          Out
                        </span>
                      ) : role ? (
                        <span
                          className={cn(
                            "shrink-0 rounded-full px-1.5 py-0.5 text-[0.6rem] font-semibold",
                            role === "start_frame"
                              ? "bg-primary/10 text-primary"
                              : "bg-muted text-muted-foreground",
                          )}
                        >
                          {role === "start_frame" ? "Start" : role === "end_frame" ? "End" : "Ref"}
                        </span>
                      ) : undefined
                    }
                    onRemove={remove?.onClick}
                    removeLabel={remove?.label}
                    removeKind={remove?.kind}
                  />
                );
              })}
              {pendingInputs.map((p) => (
                <RailPendingItem key={p.id} label={p.label} />
              ))}
              </>
            )}

            <div className="mx-2.5 my-2 h-px bg-border" />
            <RailItem
              icon={<History className="size-4 text-primary" />}
              label="History"
              active={selected === "history"}
              onClick={() => setSelected("history")}
              badge={
                versions.length > 0 ? (
                  <span className="shrink-0 text-xs text-muted-foreground">{versions.length}</span>
                ) : undefined
              }
            />
            <RailItem
              icon={<SlidersHorizontal className="size-4 text-primary" />}
              label="Details"
              active={selected === "details"}
              onClick={() => setSelected("details")}
            />
            <RailItem
              icon={<FileInput className="size-4 text-primary" />}
              label="Sent to model"
              active={selected === "request"}
              onClick={() => setSelected("request")}
            />
          </nav>

          {/* Detail pane: the middle column swaps with the rail selection; the output column on
              the right is ALWAYS visible so the operator can tune while watching the result. */}
          {/* No overflow-hidden: it would crop the raised column's left shadow.
              The columns inside own their scrolling.
              min-w-0 HERE as well as on the middle column: that column's own min-w-0 only
              governs how it sizes inside this row — this row's automatic minimum is still the
              min-content width of everything in it, and a w-[54%] item contributes its CONTENT
              to that, not 54%. The reference strip is a no-wrap run of w-40 tiles (its own
              overflow-x-auto doesn't cap its min-content), so ten references made this row
              ~1,700px wide; the body's overflow-hidden then clipped the video column off the
              right edge, while 54% of the inflated row filled the screen. */}
          <div className="flex min-h-0 min-w-0 flex-1">
            {/* Middle column */}
            {/* min-w-0: without it this flex item's automatic minimum size is its content's
                min-content width, so one long unbreakable string inside any pane silently
                overrides w-[54%] and squeezes the video column beside it. */}
            <div className="min-h-0 w-1/2 min-w-0 shrink-0 overflow-y-auto border-x border-primary/25 bg-card panel-raised xl:w-[54%]">
              {/* D284 — Edit voice takes over this column, as Image Gen's Edit does (D493: from the
                  Edit menu, with a back arrow to the generate settings). */}
              {selected === "video" && changeVoiceOpen && (
                <div className="flex flex-col gap-6 px-6 py-5">
                  <VideoGenEditPanelHeader title="Edit voice" onBack={() => setCentreMode("generate")} />
                  <VideoGenChangeVoice
                    nodeId={nodeId}
                    versions={versions}
                    // The take = the version the output column is showing, like Image Gen's Edit.
                    sourceId={activeVersion?.output && !activeVersion.error ? activeVersion.id : null}
                    running={isGenerating}
                    locked={lockReason}
                    changing={isChangingVoice}
                    value={voiceChangeProp}
                    defaultVoiceId={presenterVoiceId}
                    onChange={(next) => onPatch({ voiceChange: next })}
                    // Stays open, like Image Gen's Edit: the video on the right shows the
                    // change in progress. Marked now rather than on the Realtime insert, so
                    // there is no gap where the button is idle again.
                    onApplied={() => {
                      videoRef.current?.pause(); // the veil covers the controls
                      setGenerating(true, "voice");
                      setLastError(null);
                    }}
                  />
                </div>
              )}

              {/* D483 — Edit video takes over this column, as Edit voice does (D493). */}
              {selected === "video" && editVideoOpen && (
                <div className="flex flex-col gap-6 px-6 py-5">
                  <VideoGenEditPanelHeader title="Edit video" onBack={() => setCentreMode("generate")} />
                  <VideoGenEditVideo
                    nodeId={nodeId}
                    versions={versions}
                    sourceId={activeVersion?.output && !activeVersion.error ? activeVersion.id : null}
                    images={upstreamImages}
                    running={isGenerating && !isEditingVideo}
                    editing={isEditingVideo}
                    locked={lockReason}
                    value={videoEditProp}
                    onChange={(next) => onPatch({ videoEdit: next })}
                    nodeModelId={modelIdProp ?? null}
                    onStarted={() => {
                      videoRef.current?.pause();
                      setLastError(null);
                    }}
                  />
                </div>
              )}

              {/* Video — flat, independently-collapsible peer groups (Frames / Output / Fine-tune / Advanced) */}
              {selected === "video" && !changeVoiceOpen && !editVideoOpen && (
                <div className="flex min-h-full flex-col gap-10 px-6 py-5">
                  {/* Model first: it decides which roles exist, which params show, and which
                      combinations are legal, so every choice below it is downstream of this one. */}
                  {/* Output settings share the model's card: resolution and duration are
                      properties OF the chosen model — its options, its locks — so a separate
                      "Output settings" heading split one decision across two places. */}
                  <RetiredModelNotice
                    className="-mb-7"
                    retiredModelId={retiredModelId}
                    onDismiss={() => onPatch({ retiredModelId: undefined })}
                  />
                  <VideoGenModelPicker
                    modelId={modelId}
                    onModelChange={handleModelChange}
                    // D430 — the multishot lock is known from the store, so only the single-shot
                    // lane with nothing cached waits (its presenter rules come from the fetch).
                    loading={loadingConnected && !upstreamQuery.data && !isMultishotPromptConnected}
                    unavailable={presenterUnavailable}
                    lockedToModelIds={multishotModelIds}
                    restrictionReason={
                      isMultishotPromptConnected
                        ? multishotRestrictionReason(effectiveMultishotModel)
                        : undefined
                    }
                  >
                    <VideoGenParamsPanel
                      modelId={modelId}
                      params={effectiveParams}
                      onParamChange={handleParamChange}
                      lockedParams={constraints.lockedParams}
                      lockedParamReasons={constraints.lockedParamReasons}
                      fixedParams={
                        ladderDuration !== undefined
                          ? {
                              duration: {
                                value: `${ladderDuration}s`,
                                note: multishotNodeId
                                  ? `${ladderDurationNote} Click to open it and change shot lengths.`
                                  : ladderDurationNote,
                                onOpen: multishotNodeId ? openMultishotNode : undefined,
                              },
                            }
                          : undefined
                      }
                      group="primary"
                    />
                    {/* D216 — duration defaulted to the upstream shot's own total rather than the
                        model spec's flat number; say so, and say where the number came from. Sits
                        outside VideoGenParamsPanel (whose param rows carry no helper-text slot)
                        rather than adding one there for a single param on a single model. Cleared
                        the instant the operator edits duration themselves — see handleParamChange. */}
                    {durationIsDerived && (
                      <p className="mt-2 text-[0.7rem] text-muted-foreground">
                        Derived from this shot ({String(effectiveParams.duration)}s)
                      </p>
                    )}

                    {/* Advanced settings — restored (operator request 2026-09-09).
                        The section was deleted in 7e1c643, which silently orphaned every param
                        in the group: `audio` was still sent on every request and still priced
                        into every estimate, while the operator had no control to set it, so a
                        Kling clip could only ever come back silent. `hasParamsInGroup` was left
                        behind in the panel with a doc comment saying it "drives showing the
                        Advanced section" — this is the caller it was written for.

                        Closed by default, and gated on the model actually having a visible
                        advanced param: an empty disclosure is worse than none, and most models
                        here have nothing in this group. Collapsed rather than promoted to
                        primary because these are genuine fine-tunes next to resolution and
                        duration — the same call the Multishot Prompt view's look block makes. */}
                    {hasParamsInGroup(videos.get(modelId), "advanced") && (
                      <Accordion className="mt-4 border-t border-border pt-3">
                        <AccordionItem value="advanced" className="border-none">
                          <AccordionTrigger className="py-0 hover:no-underline">
                            <span className="flex items-center gap-1.5">
                              <SlidersHorizontal
                                className="size-3.5 text-primary"
                                strokeWidth={1.5}
                              />
                              <span className="text-eyebrow">Advanced</span>
                            </span>
                          </AccordionTrigger>
                          <AccordionContent className="pt-3">
                            <VideoGenParamsPanel
                              modelId={modelId}
                              params={effectiveParams}
                              onParamChange={handleParamChange}
                              lockedParams={constraints.lockedParams}
                              lockedParamReasons={constraints.lockedParamReasons}
                              group="advanced"
                            />
                          </AccordionContent>
                        </AccordionItem>
                      </Accordion>
                    )}
                  </VideoGenModelPicker>
                  {presenterAvatar && (
                    <VideoGenPresenterNotes name={presenterAvatar.name} notes={presenterNotes} />
                  )}
                  {(() => {
                    return (
                      <>
                        {/* The spine heads the Frames section: it is the summary of exactly what
                            the thumbnails below assign. Rendered unconditionally — D95 wants the
                            empty slots visible AT REST, and gating on connected images would hide
                            the shape of the shot precisely when nothing has been set up yet. */}
                        <LeftSection icon={ImageIcon} label="Frames">
                          <div className="flex flex-col gap-4">
                            <VideoGenShotSpine model={spineModel} />
                            <VideoGenConnectedSection
                              promptNode={null}
                              images={upstreamImages}
                              imageRoles={effectiveImageRoles}
                              imageInputs={cappedImageInputs}
                              onRoleChange={handleRoleChange}
                              onOpenDetail={(id) => setSelected(id)}
                              leftOut={leftOutReason}
                              disableFrameInputs={constraints.disableFrameInputs}
                              disableRefs={constraints.disableRefs}
                              onReset={handleReset}
                            />
                          </div>
                        </LeftSection>
                      </>
                    );
                  })()}

                  {/* Generate closes the column, after every setting it depends on —
                      it used to sit in the page header, far from the controls that
                      decide what it will cost and whether it is even legal to run.
                      D435 — the same pinned GenerateFooter every node has. */}
                  <GenerateFooter
                    className="-mx-6 -mb-5"
                    label={videoUrl ? "Re-generate" : "Generate video"}
                    busy={isGenerating}
                    busyLabel={isChangingVoice ? "Changing voice…" : isEditingVideo ? "Editing…" : "Generating…"}
                    onClick={handleGenerate}
                    disabled={isGenerating || disableGenerate || !editable || viewing.isViewingOther}
                    disabledReason={disableGenerate ? disableGenerateReason : null}
                    credits={estimatedCredits}
                    // D551 — Omni's estimate counts the images sent, which are known only once
                    // the connected inputs have loaded; a number before then reads too low.
                    estimating={loadingConnected || priceLoading}
                    notice={
                      viewing.isViewingOther ? (
                        <ActiveOnlyNotice label={viewedLabel} />
                      ) : promptGap && promptNode ? (
                        <span className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                          {promptGap}
                          <Button variant="link" size="xs" className="h-auto shrink-0 px-0" onClick={openPromptNode}>
                            Open the prompt
                          </Button>
                        </span>
                      ) : undefined
                    }
                  />
                </div>
              )}

              {/* Connected node — role assignment / read-only detail */}
              {isNodeSelected &&
                (selectedDetailItem ? (
                  <VideoGenDetailPanel
                    item={selectedDetailItem}
                    promptNode={promptNode}
                    images={upstreamImages}
                    imageRoles={effectiveImageRoles}
                    imageInputs={cappedImageInputs}
                    onRoleChange={handleRoleChange}
                    onBack={() => setSelected("video")}
                  />
                ) : (
                  <div className="flex h-full items-center justify-center px-6 py-6">
                    <p className="text-sm text-muted-foreground">
                      {showConnectedSkeleton ? "Loading…" : "This input has no preview yet."}
                    </p>
                  </div>
                ))}

              {/* History — every generation */}
              {selected === "history" && (
                <div className="px-6 py-5">
                  {loadingVersions ? (
                    <div className="space-y-2">
                      <div className="h-3 w-24 animate-pulse rounded bg-muted-foreground/20" />
                      <div className="space-y-1.5 pt-1">
                        {Array.from({ length: 3 }).map((_, i) => (
                          <div key={i} className="flex items-center gap-2">
                            <div className="size-2 shrink-0 animate-pulse rounded-full bg-muted-foreground/20" />
                            <div className="h-3 animate-pulse rounded bg-muted-foreground/20" style={{ width: `${55 + i * 12}%` }} />
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : versions.length > 0 ? (
                    <div className="flex flex-col gap-3">
                    {/* D433 — Restore lives beside the list the take was chosen from. */}
                    {viewing.isViewingOther && viewed && (
                      <VersionViewingBar
                        viewedLabel={viewedLabel}
                        viewedCreatedAt={viewed.createdAt}
                        activeLabel={activeLabel}
                        canRestore={editable && !viewed.error && Boolean(viewed.output)}
                        restoring={restoring}
                        onBack={viewing.backToActive}
                        onRestore={() => void handleRestoreVersion(viewed.id)}
                      />
                    )}
                    <VideoGenVersionHistory
                      versions={versions}
                      activeVersionId={activeVersionId}
                      viewedVersionId={viewed?.id ?? null}
                      onView={viewing.view}
                    />
                    </div>
                  ) : (
                    <p className="text-sm text-muted-foreground">
                      No generations yet — every attempt will show up here.
                    </p>
                  )}
                </div>
              )}

              {/* Details — active constraint rules */}
              {selected === "details" && (
                <div className="flex flex-col gap-6 px-6 py-5">
                  {/* R10.1. Under Details, in a "Review" section — the same place and the
                      same shape image-gen uses. Sign-off must sit in one predictable spot
                      across node types, or a reviewer has to re-learn the layout per
                      asset. */}
                  <LeftSection icon={BadgeCheck} label="Review">
                    {/* Skeleton while the versions request is in flight. Without it this
                        showed "Generate a video first…" — a definite, wrong answer — and
                        then snapped to the approval control when the fetch landed. Saying
                        nothing is loaded yet beats saying the wrong thing confidently. */}
                    {loadingVersions ? (
                      <ApprovalSkeleton />
                    ) : activeVersionId ? (
                      <div className="flex flex-col gap-3">
                        {viewing.isViewingOther && <ActiveOnlyNotice label={viewedLabel} />}
                        <InlineApprovalBar
                          status={approvalStatus}
                          note={approvalNote}
                          approvedByName={approvedByName}
                          approvedAt={approvedAt}
                          saving={approvalSaving}
                          // R7.1/D160: not gated on `editable` — approval writes only to
                          // node_versions, outside what the D33 lock serialises.
                          canApprove={canApprove && !viewing.isViewingOther}
                          onSet={saveApproval}
                          annotationCount={reviewDrafts.drafts.length}
                          annotating={reviewAnnotating}
                          annotateLabel="Annotate a frame"
                          onToggleAnnotate={
                            videoUrl && !viewing.isViewingOther
                              ? () => {
                                  // D284: annotating and the Change voice workspace don't combine.
                                  const next = !reviewAnnotating;
                                  setReviewAnnotating(next);
                                  if (next) {
                                    setChangeVoiceOpen(false);
                                    setEditVideoOpen(false);
                                  }
                                  setCapturedFrame(null);
                                  setOpenTimecode(null);
                                }
                              : undefined
                          }
                          onConfirmDiscardDrafts={async () => {
                            const ok = await discardConfirm.confirm(
                              reviewDrafts.drafts.length,
                            );
                            if (ok) {
                              reviewDrafts.clear();
                              setReviewAnnotating(false);
                              setCapturedFrame(null);
                              setPendingBounds(null);
                            }
                            return ok;
                          }}
                        />
                        <AnnotationList
                          readOnly={false}
                          groups={groupByTimecode(reviewDrafts.drafts)}
                          onSeek={seekTo}
                          onRemove={reviewDrafts.remove}
                        />
                        {/* What was sent, for both roles. A timecode chip seeks the
                            player AND opens that frame's stored still. */}
                        {showStoredAnnotations && (
                          <AnnotationList
                            readOnly
                            groups={groupByTimecode(
                              reviewAnnotations.map((a) => ({
                                seq: a.seq,
                                note: a.note,
                                timecodeMs: a.timecodeMs,
                              })),
                            )}
                            activeSeq={openAnnotationSeq}
                            onSeek={(ms) => {
                              seekTo(ms);
                              setOpenTimecode(ms);
                              setOpenAnnotationSeq(null);
                            }}
                            onSelect={(item) => {
                              // Row click does the whole gesture: seek the player to the
                              // frame the note is about, reveal that frame's regions, and
                              // open this note. Toggling it off leaves the regions up.
                              if (item.timecodeMs !== null) {
                                seekTo(item.timecodeMs);
                                setOpenTimecode(item.timecodeMs);
                              }
                              setOpenAnnotationSeq((cur) =>
                                cur === item.seq ? null : item.seq,
                              );
                            }}
                          />
                        )}
                      </div>
                    ) : (
                      <p className="text-sm text-muted-foreground">
                        Generate a video first to review and approve it.
                      </p>
                    )}
                  </LeftSection>
                  <ActiveRulesCard constraints={constraints} />
                </div>
              )}

              {/* Sent to model — the prompt, images and settings the active version's request
                  actually carried. Frozen provenance, never the node's current settings: the
                  operator can retune the panel on the left without changing what this reports. */}
              {selected === "request" && (
                loadingVersions ? (
                  <div className="space-y-2 px-6 py-5">
                    {Array.from({ length: 4 }).map((_, i) => (
                      <div
                        key={i}
                        className="h-4 animate-pulse rounded bg-muted-foreground/20"
                        style={{ width: `${70 - i * 8}%` }}
                      />
                    ))}
                  </div>
                ) : viewed ? (
                  <VideoGenRequestPanel version={viewed} labelById={labelById} />
                ) : (
                  <p className="px-6 py-5 text-sm text-muted-foreground">
                    No request recorded yet — generate a video to capture the prompt, images and
                    settings sent to the model.
                  </p>
                )
              )}
            </div>

            {/* Right column — the video, always visible. Faintly sunk so the
                settings column reads as raised against it. */}
            <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-3 bg-muted/20 px-6 py-5">
              {/* D433 — a fixed one-line header that never changes height, so the player below never
                  moves. Versions are picked in History (the rail), not stepped here; while an
                  older take plays, a quiet tag names it beside the heading. */}
              <div
                className="flex h-8 min-w-0 max-w-full shrink-0 items-center gap-3"
                style={playerBoxWidth && mode !== "empty" && !viewing.isViewingOther ? { width: playerBoxWidth } : undefined}
              >
                <div className="flex shrink-0 items-center gap-1.5">
                  <Clapperboard className="size-3.5 text-primary" strokeWidth={1.5} />
                  <span className="text-eyebrow">Video</span>
                </div>
                {viewing.isViewingOther && viewed ? (
                  <ViewingTag label={viewedLabel} />
                ) : null}
                {/* D493 — Edit video and Edit voice act on the active take: once there is a finished
                    one, and not while an older take plays. */}
                {!loadingVersions && versions.some((v) => v.output && !v.error) && !viewing.isViewingOther && (
                  <div className="ml-auto">
                    <VideoGenEditMenu
                      mode={centreMode}
                      onModeChange={setCentreMode}
                      edit={{
                        running: isEditingVideo,
                        // Free during an edit (the mode it runs in), but not while anything else runs.
                        disabled: !editable || Boolean(lockReason) || (isGenerating && !isEditingVideo),
                      }}
                      voice={{
                        running: isChangingVoice,
                        // Free during a voice change, but not while anything else runs.
                        disabled: !editable || Boolean(lockReason) || (isGenerating && !isChangingVoice),
                      }}
                    />
                  </div>
                )}
              </div>
              <div className="min-h-0 flex-1">
                {viewing.isViewingOther && viewed ? (
                  viewed.output ? (
                    // Plain playback of the viewed take: annotations, markers and the voice
                    // workspace belong to the active version only.
                    // D433 — framed exactly as the active take (below), so stepping versions
                    // never changes the box.
                    <div className="relative h-full min-h-0 w-fit max-w-full">
                      {playerLoading}
                      <video
                        key={viewed.output}
                        ref={measurePlayerFrame}
                        src={viewed.output}
                        controls
                        playsInline
                        onLoadedMetadata={measurePlayer}
                        onLoadedData={onPlayerReady}
                        onError={onPlayerReady}
                        className={playerFade}
                        style={{ aspectRatio: playerRatio }}
                      />
                    </div>
                  ) : (
                    <VersionOutputEmpty noun="video" />
                  )
                ) : (
                <>
                {mode === "skeleton" && (
                  // the chosen shape, flush left — the same footprint the result frame will occupy.
                  // Measured like the player, so the header (and its Edit menu) keeps the frame's
                  // width while a new take generates instead of jumping to the column's far edge.
                  <div ref={measurePlayerBox} className="h-full max-w-full animate-pulse rounded-xl bg-muted-foreground/15" style={{ aspectRatio: parseAspectRatio(params.aspect_ratio) ?? 9 / 16 }} />
                )}
                {mode === "empty" && (
                  <div className="flex size-full items-center justify-center rounded-xl border border-dashed border-border">
                    <div className="text-center px-8">
                      <Clapperboard
                        className="mx-auto size-8 text-muted-foreground/40"
                        strokeWidth={1.5}
                      />
                      <p className="mt-3 text-sm font-medium text-muted-foreground">
                        Not generated yet
                      </p>
                      <p className="mt-1 text-xs text-muted-foreground/70">
                        Tune your params and click Generate.
                      </p>
                    </div>
                  </div>
                )}
                {mode === "result" && videoUrl && capturedFrame && (
                  // The captured still IS the canvas base — painting on a moving picture
                  // would annotate whichever frame happened to be showing at commit.
                  <div className="flex h-full min-h-0 flex-col gap-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-muted-foreground">
                        Frame at {formatTimecode(capturedFrame.timecodeMs)}
                      </span>
                      <Button
                        type="button"
                        variant="ghost"
                        size="xs"
                        onClick={() => {
                          reviewCanvasRef.current?.clear();
                          setPendingBounds(null);
                          setCapturedFrame(null);
                        }}
                      >
                        <ArrowLeft className="size-3" strokeWidth={1.5} />
                        Back to video
                      </Button>
                    </div>
                    <div className="min-h-0 flex-1">
                      <ReviewAnnotationCanvas
                        ref={reviewCanvasRef}
                        baseUrl={`data:image/png;base64,${capturedFrame.base64}`}
                        alt={`Frame at ${formatTimecode(capturedFrame.timecodeMs)}`}
                        hintText="Paint a region on this frame, then write its note."
                        onStrokeEnd={(b) => setPendingBounds(b)}
                        overlay={
                          <>
                            {reviewDrafts.drafts
                              .filter(
                                (d) => d.timecodeMs === capturedFrame.timecodeMs && d.bounds,
                              )
                              .map((d) => (
                                <AnnotationPin
                                  key={d.seq}
                                  seq={d.seq}
                                  x={d.bounds!.x + d.bounds!.w / 2}
                                  y={d.bounds!.y + d.bounds!.h / 2}
                                />
                              ))}
                            {pendingBounds && (
                              <AnnotationNotePopover
                                mode="compose"
                                seq={reviewDrafts.drafts.length + 1}
                                bounds={pendingBounds}
                                onCommit={(noteText) => {
                                  const overlay =
                                    reviewCanvasRef.current?.toOverlayBase64();
                                  if (overlay) {
                                    reviewDrafts.commit(pendingBounds, overlay, noteText, {
                                      kind: "video-frame",
                                      timecodeMs: capturedFrame.timecodeMs,
                                    });
                                    reviewCanvasRef.current?.clear();
                                    // BUG-003: that was the last one allowed — stop painting.
                                    if (
                                      reviewDrafts.drafts.length + 1 >=
                                      MAX_ANNOTATIONS_PER_DECISION
                                    ) {
                                      setReviewAnnotating(false);
                                    }
                                  }
                                  setPendingBounds(null);
                                }}
                                onCancel={() => {
                                  reviewCanvasRef.current?.clear();
                                  setPendingBounds(null);
                                }}
                              />
                            )}
                          </>
                        }
                      />
                    </div>
                  </div>
                )}

                {mode === "result" && videoUrl && !capturedFrame && (
                  // Height-driven frame at the video's own shape, flush left — same treatment as the
                  // image-gen result: the border hugs the video instead of a
                  // width-forced box painting gutters inside it.
                  <div className="flex h-full min-h-0 flex-col">
                    {activeVoice?.status === "failed" && (
                      <p className="mb-1 text-xs text-muted-foreground">
                        Voice change failed — showing the original audio.
                      </p>
                    )}
                    {markerTimecodes.length > 0 && videoDurationMs > 0 && (
                      <div className="relative mb-1 h-2 w-full rounded-full bg-muted">
                        {markerTimecodes.map((ms, i) => (
                          <span
                            key={ms}
                            className="absolute top-1/2 flex size-3.5 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-primary text-[8px] font-bold text-primary-foreground"
                            style={{
                              left: `${Math.min(99, (ms / videoDurationMs) * 100)}%`,
                            }}
                          >
                            {i + 1}
                          </span>
                        ))}
                      </div>
                    )}
                    <div ref={measurePlayerBox} className="relative min-h-0 w-fit max-w-full flex-1">
                      {playerLoading}
                      {/* D492 — which take this is, on the take itself. */}
                      {activeLabel && (
                        <span className="pointer-events-none absolute left-2 top-2 z-30 rounded-full bg-foreground/70 px-2 py-0.5 text-[0.7rem] font-medium text-background">
                          {activeLabel}
                        </span>
                      )}
                      <video
                        // While annotating, the frame has to be readable back out of a
                        // canvas — and GCS public objects send no CORS headers (see
                        // api/image-proxy, D37 §8), so a bare crossOrigin load would fail
                        // outright. Same-origin proxy ONLY in that mode: normal playback
                        // keeps the direct URL and is untouched by this feature. The key
                        // forces the remount that a crossOrigin change requires.
                        key={`${reviewAnnotating ? "annotate" : "play"}:${videoUrl}`}
                        ref={(el) => {
                          videoRef.current = el;
                          measurePlayerFrame(el);
                        }}
                        src={
                          reviewAnnotating
                            ? `/api/image-proxy?url=${encodeURIComponent(videoUrl)}`
                            : videoUrl
                        }
                        crossOrigin={reviewAnnotating ? "anonymous" : undefined}
                        controls
                        onPause={() => setVideoPaused(true)}
                        onPlay={() => {
                          setVideoPaused(false);
                          setOpenTimecode(null);
                          setOpenAnnotationSeq(null);
                        }}
                        onLoadedMetadata={(e) => {
                          setVideoDurationMs(
                            Number.isFinite(e.currentTarget.duration)
                              ? e.currentTarget.duration * 1000
                              : 0,
                          );
                          measurePlayer(e);
                        }}
                        onLoadedData={onPlayerReady}
                        onError={onPlayerReady}
                        className={playerFade}
                        style={{ aspectRatio: playerRatio }}
                      />

                      {/* D284 — the take being re-voiced stays in place under a veil, the same
                          treatment Image Gen gives an image being edited. */}
                      {(isChangingVoice || isEditingVideo) && (
                        <div className="absolute inset-0 z-40 flex items-center justify-center rounded-xl bg-background/60 backdrop-blur-sm">
                          <div className="flex items-center gap-2 rounded-full border border-border bg-background/90 px-3 py-1.5 text-sm font-medium shadow-card">
                            {isEditingVideo ? (
                              <Sparkles className="size-4 animate-pulse text-primary" strokeWidth={1.5} />
                            ) : (
                              <AudioLines className="size-4 animate-pulse text-primary" strokeWidth={1.5} />
                            )}
                            {isEditingVideo ? "Editing the video…" : "Changing voice…"}
                          </div>
                        </div>
                      )}

                      {reviewAnnotating && videoPaused && (
                        <div className="absolute right-2 top-2 z-20">
                          <Button
                            type="button"
                            size="xs"
                            onClick={() => {
                              const v = videoRef.current;
                              if (!v) return;
                              try {
                                setCapturedFrame(captureFrame(v));
                                setPendingBounds(null);
                              } catch (e) {
                                toast.error(
                                  e instanceof FrameCaptureError
                                    ? e.message
                                    : "This frame can't be captured.",
                                );
                              }
                            }}
                          >
                            <PencilLine className="size-3" strokeWidth={1.5} />
                            Annotate frame
                          </Button>
                        </div>
                      )}

                      {/* Read path (D249): the regions painted straight onto the PLAYER,
                          which the chip has already seeked and paused at this timecode.
                          No stored still — a full-res frame could not ride the action body
                          in the first place, and the version's video is immutable, so the
                          timecode always resolves to the same picture.

                          pointer-events-none: this layer must not swallow clicks on the
                          native controls underneath, so dismissal is the button below and
                          pressing play (onPlay clears openTimecode). */}
                      {openGroup.length > 0 && (
                        <div className="pointer-events-none absolute inset-0 z-30 rounded-xl [&_button]:pointer-events-auto">
                          {openGroup.map((a) =>
                            a.maskUrl ? (
                              /* eslint-disable-next-line @next/next/no-img-element */
                              <img
                                key={a.id}
                                src={a.maskUrl}
                                alt=""
                                className="pointer-events-none absolute inset-0 size-full object-contain opacity-40"
                              />
                            ) : null,
                          )}
                          {openGroup.map((a, i) => (
                            <AnnotationPin
                              key={a.id}
                              seq={a.seq}
                              x={a.bounds ? a.bounds.x + a.bounds.w / 2 : 0.04}
                              y={a.bounds ? a.bounds.y + a.bounds.h / 2 : 0.06 + i * 0.08}
                              active={openAnnotationSeq === a.seq}
                              onClick={() =>
                                setOpenAnnotationSeq((cur) =>
                                  cur === a.seq ? null : a.seq,
                                )
                              }
                            />
                          ))}
                          {/* The note itself, on the frame it belongs to (D250). */}
                          {openGroup
                            .filter((a) => a.seq === openAnnotationSeq)
                            .map((a, i) => (
                              <AnnotationNotePopover
                                key={a.id}
                                mode="read"
                                seq={a.seq}
                                note={a.note}
                                authorLine={
                                  latestChangeRequest
                                    ? `${latestChangeRequest.reviewerName ?? "Reviewer"} \u00b7 ${formatRelativeTime(latestChangeRequest.decidedAt)}`
                                    : null
                                }
                                bounds={
                                  a.bounds ?? { x: 0.08, y: 0.06 + i * 0.08, w: 0, h: 0 }
                                }
                              />
                            ))}
                          <div className="pointer-events-auto absolute bottom-12 left-1/2 -translate-x-1/2">
                            <Button
                              type="button"
                              variant="outline"
                              size="xs"
                              className="bg-background/80 backdrop-blur-sm"
                              onClick={() => {
                                setOpenTimecode(null);
                                setOpenAnnotationSeq(null);
                              }}
                            >
                              Hide regions · {formatTimecode(openTimecode as number)}
                            </Button>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                )}
                </>
                )}
              </div>

            </div>
          </div>
        </div>

        <DiscardAnnotationsDialog {...discardConfirm.dialogProps} />

        {/* ── Dialog hub — all dialogs driven by pendingDialog state ── */}
        <AlertDialog
          open={pendingDialog !== null}
          onOpenChange={(open) => { if (!open) setPendingDialog(null); }}
        >
          <AlertDialogContent>
            {pendingDialog?.type === "no-roles" && (
              <>
                <AlertDialogHeader>
                  <AlertDialogTitle>No frame selected</AlertDialogTitle>
                  <AlertDialogDescription>
                    You have connected images but haven&apos;t assigned any role (start frame, end
                    frame, or reference). Generate anyway using only the text prompt?
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Cancel</AlertDialogCancel>
                  <AlertDialogAction onClick={() => void doGenerate()}>
                    Generate anyway
                  </AlertDialogAction>
                </AlertDialogFooter>
              </>
            )}

          </AlertDialogContent>
        </AlertDialog>
      </NodeFocusSheetContent>
    </NodeFocusSheet>
  );
}
