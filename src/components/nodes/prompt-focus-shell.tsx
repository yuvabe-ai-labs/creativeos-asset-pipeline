"use client";

import { useState, type ReactNode } from "react";
import { ArrowLeft, SlidersHorizontal, FileInput, History } from "lucide-react";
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
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { EditableField } from "./editable-field";
import { GenerationErrorBadge } from "./generation-error-badge";
import { GuidedNextButton } from "@/components/canvas/guided-next-button";
import { normalizeTitle } from "@/lib/nodes/title";
import { AddConnection } from "./add-connection";
import { RailItem } from "./focus-rail-item";
import { PresenterSwitch } from "./presenter-switch";
import { ShotAssetsRail } from "./shot-assets-rail";
import {
  ConnectedDetailView,
  NodeIcon,
  type UpstreamNode,
  type ConnectedPreview,
} from "./connected-inputs-card";
import { UsagePopover } from "./prompt-usage-popover";
import { InlineApprovalBar } from "./inline-approval-bar";
import type { VersionSummary } from "./prompt-version-history";
import { PromptHistoryPane } from "./prompt-history-pane";
import { ActiveOnlyNotice } from "./active-only-notice";
import { useVersionViewing } from "@/hooks/use-version-viewing";
import { versionLabelsById } from "@/lib/generations/version-labels";
import type { ApprovalStatus } from "@/lib/approval";
import { useCanvasPermissions } from "@/components/permissions/client-permissions";
import { useNodeVersionUpdates } from "@/hooks/use-node-version-updates";
import { useCanvasEditable } from "@/components/canvas/canvas-editable-context";
import { useRailDisconnect } from "./use-rail-disconnect";

export type PromptFocusShellSlots = {
  // The version on screen (the active one unless another is being viewed).
  viewedVersion: VersionSummary | null;
  // The viewed version's label ("v1"); empty while nothing is viewed.
  viewedLabel: string;
  isViewingOther: boolean;
  // A ready-wired <InlineApprovalBar> (gated on the node area's Approve, and on viewing the active
  // version) — the caller places it beside its own eval bar.
  approvalControls: ReactNode;
};

export type PromptFocusShellProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  nodeId: string;
  title: string;
  titlePlaceholder: string;
  onTitleCommit: (title: string) => void;
  // Gates the "discard unsaved changes?" confirm on close — the caller owns the draft vs.
  // saved-output comparison that decides this, since the shape of "output" is per-prompt-type.
  dirty: boolean;
  lastError: string | null;
  generating: boolean;
  versions: VersionSummary[];
  activeVersionId: string | null;
  restoring: boolean;
  onRestoreVersion: (versionId: string) => void;
  upstream: UpstreamNode[];
  // AddConnection's targetType, e.g. "video-prompt" — which node types may feed this one.
  targetType: string;
  primaryRailIcon: ReactNode;
  primaryRailLabel: string;
  selected: string;
  onSelectedChange: (key: string) => void;
  reviewBadge?: ReactNode;
  selectedNode: ConnectedPreview | null;
  isNodeSelected: boolean;
  loadingPreview: boolean;
  approvalStatus: ApprovalStatus;
  approvalNote: string;
  approvedByName: string | null;
  approvedAt: string | null;
  approvalSaving: boolean;
  onSetApproval: (status: ApprovalStatus, note: string | null) => void;
  // Fired by the live-refresh subscription below — the caller's own re-fetch (still its own
  // versions/eval/approval state) runs here, exactly as it did before the wiring moved.
  onLiveVersionUpdate: () => void;
  // D383 — the History pane's output column: its heading, and a read-only rendering of one
  // version's result (built from the same code that renders the active result).
  outputLabel: string;
  outputIcon: ReactNode;
  // Noun for a viewed version with no output ("No prompt…"); defaults to "prompt".
  emptyNoun?: string;
  renderVersionOutput: (version: VersionSummary) => ReactNode;
  // Controls for the header's right slot, after the credits readout and a divider — e.g. a
  // view's own Cancel / Save Changes for a buffered draft. Omitted = credits readout alone.
  headerActions?: ReactNode;
  // Puts the guided next step in the header's right slot as a button, after `headerActions`
  // (Cancel, Save, then on), instead of as a text link on the Back row. Off = the Back-row link.
  guidedInHeader?: boolean;
  // The fixed tabs ("prompt" / "details" / "request") switch on `selected` internally —
  // everything about their content is per-prompt-type. The two panes generic enough to live
  // here are rendered by the shell itself: the connected-node detail (when a connected input is
  // selected) and "history", which needs nothing the shell was not already given.
  children: (slots: PromptFocusShellSlots) => ReactNode;
};

/**
 * Rail keys the shell owns. Anything else in `selected` is a connected node's id — which is how
 * each view computes `isNodeSelected`, so a key added here without being added there would make
 * the shell hunt for a connected node by that name and render an empty detail pane.
 *
 * Exported because both consumers need the identical list; two hand-maintained copies is exactly
 * how "history" would go missing from one view and not the other.
 */
export const RESERVED_RAIL_KEYS = ["prompt", "history", "details", "request"] as const;

// The scaffolding every prompt-type focus view shares: the bottom-sheet frame (back button,
// editable title, usage popover, guided-next button, error badge, discard-unsaved-changes
// confirm), the rail (the caller's own primary tab + the connected-inputs list + the fixed
// Details/Sent-to-model tabs), the connected-node read-only detail pane, the version viewing
// state (stepper, viewing bar, History pane), the approval control, and the useNodeVersionUpdates live-refresh wiring.
//
// Extracted from video-prompt-focus-view.tsx (Task 12) so the Multishot Prompt node is built
// against this instead of a copy of it — video-prompt-focus-view.tsx and prompt-focus-view.tsx
// (the image Prompt node's own focus view, not touched by this extraction) were already this
// same scaffolding duplicated once; a third copy is exactly what this shell exists to prevent.
//
// Deliberately NOT here — left where they already varied between the two existing views, or
// might reasonably vary again for a third:
//   - The compose/output body itself (instruction editor, controls, Generate button, the
//     output editor) — the "prompt" tab's content, entirely per-prompt-type.
//   - Brand KB slice toggles and the eval (pass/fail) bar — both live in the "details" tab
//     alongside `approvalControls`, but neither is generic today: eval note vs. approval note
//     have separate life cycles (see the note on `onLiveVersionUpdate`), and a future prompt
//     type may have no KB slices at all.
//   - The versions/approval fetch-and-save FUNCTIONS (fetchVersions, saveApproval, etc.) —
//     the caller keeps owning that logic and its state untouched; this shell only takes the
//     resulting values as props and renders the shared chrome around them. Moving the state
//     itself in here would have meant reconciling two independent, already-diverging refetch
//     paths in the two existing views (a live-update refresh and a post-generate refresh),
//     which risked changing which fields each one updates — exactly the kind of behaviour
//     change this extraction must not introduce.
export function PromptFocusShell({
  open,
  onOpenChange,
  nodeId,
  title,
  titlePlaceholder,
  onTitleCommit,
  dirty,
  lastError,
  generating,
  versions,
  activeVersionId,
  restoring,
  onRestoreVersion,
  upstream,
  targetType,
  primaryRailIcon,
  primaryRailLabel,
  selected,
  onSelectedChange,
  reviewBadge,
  selectedNode,
  isNodeSelected,
  loadingPreview,
  approvalStatus,
  approvalNote,
  approvedByName,
  approvedAt,
  approvalSaving,
  onSetApproval,
  onLiveVersionUpdate,
  outputLabel,
  outputIcon,
  emptyNoun,
  renderVersionOutput,
  headerActions,
  guidedInHeader = false,
  children,
}: PromptFocusShellProps) {
  const { approve: canApprove } = useCanvasPermissions(); // "video-prompt" or "multishot-prompt"
  // A pending destructive action awaiting confirmation. Replaces window.confirm so the
  // prompt stays inside the design system instead of native OS chrome.
  const [confirm, setConfirm] = useState<{
    title: string;
    description: string;
    actionLabel: string;
    onConfirm: () => void;
  } | null>(null);

  // D179: keep this panel live while it is open — the same treatment the gen focus views get.
  useNodeVersionUpdates(nodeId, open, onLiveVersionUpdate);

  // The rail's hover control: ✕ for a direct input, a link icon for one that arrives through
  // another node. Gated on the canvas lock like every other write (D33). A disconnected row that
  // was selected falls back to the node's own tab rather than a preview of a node no longer here.
  const editable = useCanvasEditable();
  // D383 — the version on screen, shared by the prompt pane and the History pane.
  const viewing = useVersionViewing(versions, activeVersionId, open);
  // D433 — an older version is picked in History and stays on screen there and in Sent to model
  // (what it sent); every other tab acts on the active version, so it shows that one.
  if (viewing.isViewingOther && selected !== "history" && selected !== "request") viewing.backToActive();
  const labelById = versionLabelsById(versions);
  const viewed = viewing.viewed;
  const viewedLabel = viewed ? labelById.get(viewed.id) ?? "" : "";
  const { removeFor } = useRailDisconnect(nodeId, (sourceId) => {
    if (selected === sourceId) onSelectedChange("prompt");
  });

  // YUV-288: navigating away must not silently drop an unsaved manual edit.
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

  // The guided next step leaves this view too, so unsaved edits get the same confirm as closing.
  // `proceed` closes the sheet itself (GuidedNextButton's onNavigate), so this must not close it.
  function confirmLeaveDirty(proceed: () => void) {
    setConfirm({
      title: "Discard unsaved changes?",
      description: "You have edits that haven't been saved. Continuing now will discard them.",
      actionLabel: "Continue",
      onConfirm: proceed,
    });
  }

  const guidedNext = (variant: "link" | "button") => (
    <GuidedNextButton
      sourceId={nodeId}
      variant={variant}
      onNavigate={() => onOpenChange(false)}
      onBeforeNavigate={dirty ? confirmLeaveDirty : undefined}
    />
  );

  const approvalControls = (
    <>
      {viewing.isViewingOther && <ActiveOnlyNotice label={viewedLabel} />}
      <InlineApprovalBar
        status={approvalStatus}
        note={approvalNote}
        saving={approvalSaving}
        // R7.1/D160: not gated on `editable` — approval writes only to node_versions, outside
        // what the D33 lock serialises. D383: gated on viewing the active version.
        canApprove={canApprove && !viewing.isViewingOther}
        onSet={onSetApproval}
        approvedByName={approvedByName}
        approvedAt={approvedAt}
      />
    </>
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
            {/* Navigation row: Back on the left, the guided next step opposite it as a text link —
                both are ways OUT of this view, so they share a row and leave the header's right
                slot to the view's own controls. With `guidedInHeader` it moves to that slot instead. */}
            <div className="flex items-center justify-between gap-4">
              <Button
                type="button"
                variant="ghost"
                onClick={requestClose}
                className="h-auto gap-1.5 border-0 p-0 text-muted-foreground transition-colors hover:bg-transparent hover:text-foreground"
              >
                <ArrowLeft className="size-4" strokeWidth={1.5} /> Back to canvas
              </Button>
              {!guidedInHeader && guidedNext("link")}
            </div>

            <header className="mt-4 flex items-center justify-between gap-4">
              <div className="min-w-0">
                <SheetTitle className="p-0 font-display text-3xl font-semibold tracking-tight">
                  <EditableField
                    value={title || ""}
                    onCommit={(t) => onTitleCommit(normalizeTitle(t))}
                    placeholder={titlePlaceholder}
                    className="font-display text-3xl font-semibold tracking-tight"
                  />
                </SheetTitle>
              </div>

              <div className="flex shrink-0 items-center gap-3">
                {/* Always rendered — pre-generation it reads "0 credits used". */}
                <UsagePopover versions={versions} />
                {(headerActions || guidedInHeader) && (
                  <>
                    <div className="h-6 w-px bg-border" aria-hidden />
                    <div className="flex items-center gap-2">
                      {headerActions}
                      {guidedInHeader && guidedNext("button")}
                    </div>
                  </>
                )}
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
              icon={primaryRailIcon}
              label={primaryRailLabel}
              active={selected === "prompt"}
              onClick={() => onSelectedChange("prompt")}
            />

            <div className="flex items-center justify-between px-2.5 pb-1 pt-3">
              <span className="text-[0.65rem] font-semibold uppercase tracking-wider text-foreground/70">
                Connected · {upstream.length}
              </span>
              <AddConnection
                targetId={nodeId}
                targetType={targetType}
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
                    onClick={() => onSelectedChange(u.id)}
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
            {/* D383: History shows the list beside the version on screen, like every other
                versioned node. It lives on the shell rather than in each view: the shell holds
                versions, the active id, the viewing state and the restore handler; each view
                supplies only how one version's output reads. */}
            <RailItem
              icon={<History className="size-4 text-primary" />}
              label="History"
              active={selected === "history"}
              onClick={() => onSelectedChange("history")}
            />
            <RailItem
              icon={<SlidersHorizontal className="size-4 text-primary" />}
              label="Details"
              active={selected === "details"}
              onClick={() => onSelectedChange("details")}
              badge={reviewBadge}
            />
            <RailItem
              icon={<FileInput className="size-4 text-primary" />}
              label="Sent to model"
              active={selected === "request"}
              onClick={() => onSelectedChange("request")}
            />
          </nav>

          {/* Detail pane */}
          {/* A flex COLUMN, so panes inside size with `flex-1` instead of `h-full`. As a plain
              block it worked only while every descendant's height resolved as a percentage
              chain, and one extra level of nesting was enough to break it — the Multishot
              Prompt's breakup view grew past the sheet instead of scrolling inside it.

              Still no overflow-hidden: it would crop the raised column's left shadow. The panes
              inside own their scrolling. */}
          <div className="flex min-h-0 min-w-0 flex-1 flex-col">
            {children({ viewedVersion: viewed, viewedLabel, isViewingOther: viewing.isViewingOther, approvalControls })}

            {selected === "history" && (
              <PromptHistoryPane
                versions={versions}
                activeVersionId={activeVersionId}
                viewing={viewing}
                outputLabel={outputLabel}
                outputIcon={outputIcon}
                emptyNoun={emptyNoun}
                renderVersionOutput={renderVersionOutput}
                canRestore={editable}
                restoring={restoring}
                onRestore={onRestoreVersion}
              />
            )}

            {/* Connected node — read-only detail. While the inputs are still being resolved,
                this shows the SHAPE of the panel rather than a centred "Loading…". */}
            {isNodeSelected &&
              (selectedNode ? (
                <ConnectedDetailView node={selectedNode} />
              ) : loadingPreview ? (
                <div className="flex min-h-0 flex-1 flex-col gap-4 px-6 py-6">
                  <Skeleton className="h-3 w-28" />
                  <Skeleton className="min-h-0 flex-1 rounded-xl" />
                </div>
              ) : (
                <div className="flex min-h-0 flex-1 items-center justify-center px-6 py-6">
                  <p className="text-sm text-muted-foreground">This input has no preview yet.</p>
                </div>
              ))}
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
