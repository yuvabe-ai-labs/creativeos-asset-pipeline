"use client";

import { useMemo, useState } from "react";
import { Handle, Position, type NodeProps } from "@xyflow/react";
import { Layers, TriangleAlert } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { useCanvasStore } from "@/components/canvas/canvas-store-provider";
import { useDeleteNode } from "@/hooks/use-delete-node";
import { useFocusViewRegistration } from "@/hooks/use-focus-view-open";
import { NodeContextMenu } from "./node-context-menu";
import { NodeCardHeader } from "./node-card-header";
import { CollapseToggle } from "./collapse-toggle";
import { CollapsedInHandle } from "./collapsed-in-handle";
import { MultishotFocusView } from "./multishot-focus-view";
import { GuidedNextButton } from "@/components/canvas/guided-next-button";
import { totalOf, type MultishotCut } from "@/lib/nodes/multishot-cuts";
import { commitDraft } from "@/lib/nodes/multishot-draft";
import { foldMultishotVoiceover, linesTooLong, secondsToSay } from "@/lib/nodes/voiceover";
import { multishotCapabilityFor, checkLadder } from "@/lib/nodes/multishot-models";
import type { MultishotNodeData } from "@/lib/canvas-nodes";

// Referentially stable: the focus view reseeds its draft when this changes identity, and a
// fresh `[]` on every render would reseed it on every render.
const NO_CUTS: MultishotCut[] = [];

/**
 * D230 — a Multishot node's clip length simply IS the sum of its cuts (operator request
 * 2026-09-03; see multishot-cuts.ts's header). There is no Total control, so the card just
 * shows the ladder's length and cut count — no "allocated/total" ratio, because there is
 * nothing separate left for the ladder to disagree with.
 *
 * The card is a read-only preview: the per-cut sliders, text editing and the add/remove
 * affordances all live in `MultishotFocusView`, opened via "Open ↗" or a double-click — the same
 * pattern every other node's focus view uses. D279/D280: shots are added and removed there, and
 * every edit is buffered behind an explicit Save, so this card always shows committed state.
 *
 * Deliberately bare otherwise: no multishot toggle (that lives in the Script now), no beat
 * switcher, and no Composer. The Shot node's four conditional controls on a 224px card are
 * exactly what splitting the node type was meant to end.
 */
export function MultishotNode({ id, data, selected }: NodeProps) {
  const updateNodeData = useCanvasStore((s) => s.updateNodeData);
  const deleteNode = useDeleteNode();
  const duplicateNode = useCanvasStore((s) => s.duplicateNode);
  const focusedNodeId = useCanvasStore((s) => s.focusedNodeId);
  const setFocusedNodeId = useCanvasStore((s) => s.setFocusedNodeId);
  const [focusOpen, setFocusOpen] = useState(false);
  const d = data as MultishotNodeData & { collapsed?: boolean };
  // D387 — collapses like a Shot: its prompt → video lane hides, the card stays as a small stack.
  const collapsed = d.collapsed === true;
  const label = `Multishot${d.order ? ` ${d.order}` : ""}`;

  const cuts = d.cuts ?? NO_CUTS;
  // D307 — the editor works on one voiceover list for the sequence; an older node's cut lines fold
  // into it here and are written there on Save. Memoised on the stored arrays: the focus view
  // reseeds its draft whenever these references change.
  const folded = useMemo(
    () => foldMultishotVoiceover({ cuts, sequenceVoiceover: d.sequenceVoiceover }),
    [cuts, d.sequenceVoiceover],
  );
  const cap = multishotCapabilityFor(d.targetModel);
  // `totalSeconds` is the stored mirror of the ladder's own length, not an independent field —
  // falls back to a fresh totalOf(cuts) only for data seeded before this field existed.
  const total = d.totalSeconds ?? totalOf(cuts);
  const ladder = checkLadder(cuts, cap);

  // D280 — the focus view buffers every edit and commits once. One patch, one updateNodeData
  // call, so `totalSeconds` (the stored mirror of the ladder's length) cannot be written without
  // the `cuts` it mirrors — `commitDraft` builds them together.
  //
  // Replaces the old write-through `setCuts` + `setTargetModel` pair. There is no unbuffered
  // write path left: the card is read-only, so this is the only writer of either field.
  const commit = (patch: ReturnType<typeof commitDraft>) => updateNodeData(id, patch);

  // Open locally (double-click / "Open ↗") OR when a shared signal points here — the
  // Generation Tray, guided flow, or the copilot's open_node (setFocusedNodeId).
  const focusViewOpen = focusOpen || focusedNodeId === id;
  const handleFocusOpenChange = (next: boolean) => {
    setFocusOpen(next);
    if (!next && focusedNodeId === id) setFocusedNodeId(null); // consume the signal
  };
  useFocusViewRegistration(id, focusViewOpen);

  return (
    <>
    <NodeContextMenu onDuplicate={() => duplicateNode(id)} onDelete={() => deleteNode(id)}>
      <div
        onDoubleClick={(e) => {
          e.stopPropagation();
          setFocusOpen(true);
        }}
        data-selected={selected}
        className={cn(
          "w-80 rounded-lg border border-border bg-card",
          "transition-all duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] hover:-translate-y-0.5 hover:scale-[1.006]",
          collapsed ? "shot-stacked" : "shadow-card",
          selected && !collapsed && "ring-2 ring-primary ring-offset-1 ring-offset-background",
        )}
      >
        <NodeCardHeader
          icon={Layers}
          nodeId={id}
          nodeType="multishot"
          title={label}
          status={
            <div className="flex items-center gap-1">
              <span
                className={cn(
                  "text-[0.6rem] tabular-nums",
                  !ladder.ok ? "text-destructive" : "text-muted-foreground",
                )}
              >
                {total}s · {cuts.length} cuts
              </span>
              <CollapseToggle nodeId={id} collapsed={collapsed} label={label} />
            </div>
          }
        />
        <div className="p-2">
          {/* Read-only preview — numbered lines, no editing. Editing lives in the focus view. */}
          <div className="nodrag max-h-28 space-y-0.5 overflow-y-auto">
            {cuts.map((cut, i) => (
              <div key={cut.id} className="flex items-center gap-1.5 rounded px-1.5 py-0.5">
                <span className="w-3 shrink-0 text-[0.6rem] text-muted-foreground">{i + 1}</span>
                <span className="min-w-0 flex-1 truncate text-[0.65rem] text-foreground/80">
                  {cut.text.trim() || "Untitled cut"}
                </span>
                <span className="shrink-0 text-[0.6rem] tabular-nums text-muted-foreground">
                  {cut.seconds}s
                </span>
              </div>
            ))}
          </div>

          {/* D642 — on the card, not only in the focus view: a clip too short for its lines cuts them off. */}
          {linesTooLong(folded.sequenceVoiceover, total) && (
            <p className="mt-1.5 flex items-center gap-1 px-1.5 text-[0.6rem] text-destructive">
              <TriangleAlert className="size-3 shrink-0" strokeWidth={1.5} />
              The lines need about {secondsToSay(folded.sequenceVoiceover)}s; this clip is {total}s.
            </p>
          )}
          {!ladder.ok && (
            <p className="mt-1.5 flex items-center gap-1 px-1.5 text-[0.6rem] text-destructive">
              <TriangleAlert className="size-3 shrink-0" strokeWidth={1.5} />
              {ladder.reason}
            </p>
          )}

          <p className="px-1.5 pt-1.5 text-[0.6rem] text-muted-foreground">
            {cap.label}
            {d.seededFrom?.scriptTitle ? ` · from "${d.seededFrom.scriptTitle}"` : ""} · full script
            context
          </p>

          <div className="mt-1.5 flex items-center gap-1.5">
            <Button
              variant="ghost"
              onClick={() => setFocusOpen(true)}
              className="nodrag -mx-1.5 h-auto gap-1 rounded-md border-0 px-1.5 py-1 text-xs text-primary transition-colors hover:bg-primary/10 hover:text-primary"
            >
              Open ↗
            </Button>
            <GuidedNextButton sourceId={id} variant="chip" />
          </div>
        </div>
        <CollapsedInHandle collapsed={collapsed} />

        {/* Lineage target (dashed Script->Multishot edge). */}
        <Handle
          type="target"
          position={Position.Left}
          className="size-4! border-2! border-card! bg-muted-foreground!"
        />
        {/* D383 — an image to see beside the sequence (its storyboard panel). Same id as the Shot's
            image handle, so the wire survives a shot ↔ multishot flip. It feeds nothing: references
            reach the sequence at the prompt node. */}
        <Handle
          id="image"
          type="target"
          position={Position.Bottom}
          className="size-4! border-2! border-card! bg-muted-foreground!"
        />
        <Handle
          type="source"
          position={Position.Right}
          className="size-4! border-2! border-card! bg-primary!"
        />
      </div>
    </NodeContextMenu>

    {/* Outside NodeContextMenu: the portaled sheet still sits in the node's React tree,
        so as a child its contextmenu/dblclick/drop events bubbled into the node card. */}
    <MultishotFocusView
      open={focusViewOpen}
      onOpenChange={handleFocusOpenChange}
      nodeId={id}
      order={d.order}
      cuts={folded.cuts ?? NO_CUTS}
      scriptTitle={d.seededFrom?.scriptTitle}
      targetModel={d.targetModel}
      // D286, D307 — stable across renders (memoised above): the focus view reseeds its draft
      // whenever this reference changes, so a fresh array per render would wipe edits in progress.
      sequenceVoiceover={folded.sequenceVoiceover}
      onCommit={commit}
    />
    </>
  );
}
