"use client";

import { useState } from "react";
import { cardDisplayName } from "@/lib/nodes/canvas-picture";
import { useCanvasId } from "@/components/canvas/canvas-id-context";
import { usePictureName } from "@/hooks/queries/picture-names";
import { Handle, Position, type NodeProps } from "@xyflow/react";
import { AlertTriangle, Loader2, Paperclip, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useCanvasStore } from "@/components/canvas/canvas-store-provider";
import { useNodeMediaSize } from "@/hooks/use-node-media-size";
import { nodeMediaBox } from "@/lib/canvas/media-fit";
import { useDeleteNode } from "@/hooks/use-delete-node";
import { useFocusViewRegistration } from "@/hooks/use-focus-view-open";
import type { FileNodeData } from "@/lib/canvas-nodes";
import { FileFocusView } from "./file-focus-view";
import { useNodeConnectionState } from "./use-node-connection-state";
import { NodeContextMenu } from "./node-context-menu";
import { NodeCardHeader } from "./node-card-header";
import { NodeMedia } from "./node-media";

const KIND_LABELS = { text: "TXT", image: "IMG", document: "DOC" } as const;

export function FileNode({ id, data, selected }: NodeProps) {
  const updateNodeData = useCanvasStore((s) => s.updateNodeData);
  const deleteNode = useDeleteNode();
  const duplicateNode = useCanvasStore((s) => s.duplicateNode);
  const focusedNodeId = useCanvasStore((s) => s.focusedNodeId);
  const setFocusedNodeId = useCanvasStore((s) => s.setFocusedNodeId);
  const d = data as FileNodeData;
  // D620 — untitled, it is called by its picture's card name (read from the canvas's one load).
  const cardOf = usePictureName(useCanvasId());
  const [focusOpen, setFocusOpen] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const connState = useNodeConnectionState(id, "file");

  const hasFile = !!d.filename;
  const showUploading = isUploading || d.uploading === true;
  const uploadError = d.uploadError;

  // D384 — the tile takes the image's shape. Upload already stored imageWidth/imageHeight.
  const media = useNodeMediaSize(
    id,
    { width: d.mediaWidth ?? d.imageWidth, height: d.mediaHeight ?? d.imageHeight },
    null,
  );
  const showImage = d.fileKind === "image" && Boolean(d.fileUrl) && !showUploading && !uploadError;
  const box = showImage ? nodeMediaBox(media.ratio, "input") : null;

  // Pixel dimensions for image files: the loaded thumbnail is the source of truth
  // (works for any origin); stored width/height are a same-frame fallback.
  const dims = media.measured
    ? { w: media.measured.width, h: media.measured.height }
    : d.imageWidth && d.imageHeight
      ? { w: d.imageWidth, h: d.imageHeight }
      : null;
  const sizeLabel = d.fileKind === "image" && dims ? `${dims.w} × ${dims.h}` : "";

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
    <NodeContextMenu
      onDuplicate={() => duplicateNode(id)}
      onDelete={() => deleteNode(id)}
    >
    <div
      onDoubleClick={(e) => {
        e.stopPropagation();
        setFocusOpen(true);
      }}
      style={box ? { width: box.cardWidth } : undefined}
      className={cn(
        !box && "w-44",
        "group rounded-lg border border-border bg-card shadow-card",
        "transition-all duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] hover:-translate-y-0.5 hover:scale-[1.006]",
        selected && "ring-2 ring-primary ring-offset-1 ring-offset-background",
        connState === "invalid" && "opacity-60 pointer-events-none",
      )}
    >
      <NodeCardHeader
        icon={Paperclip}
        nodeId={id}
        nodeType="file"
        title={d.title ?? ""}
        placeholder={cardDisplayName(cardOf(d.fileUrl)) ?? "Untitled file"}
        onCommitTitle={(t) => updateNodeData(id, { title: t })}
        status={
          <div className="flex items-center gap-1">
            {showUploading ? (
              <Loader2 className="size-3 animate-spin text-primary" />
            ) : uploadError ? (
              <AlertTriangle
                className="size-3 text-destructive"
                strokeWidth={2}
                aria-label={uploadError}
              />
            ) : (
              <span
                className={cn(
                  "size-1.5 rounded-full",
                  hasFile ? "bg-primary" : "bg-muted-foreground/40",
                )}
                title={hasFile ? "File attached" : "No file"}
              />
            )}
            {d.useLlm && <Sparkles className="size-2.5 text-primary" />}
          </div>
        }
      />

      {/* image thumbnail slot: loader while uploading, error if failed, image if ready */}
      {box && d.fileUrl ? (
        <NodeMedia kind="image" src={d.fileUrl} alt={d.filename ?? "image"} box={box} onMeasured={media.onMeasured} edge />
      ) : (d.fileKind === "image" || showUploading) && (
        <div className="flex h-16 items-center justify-center overflow-hidden border-b border-border bg-muted/40">
          {showUploading ? (
            <Loader2
              className="size-4 animate-spin text-muted-foreground"
              strokeWidth={1.5}
            />
          ) : uploadError ? (
            <div className="flex flex-col items-center gap-1 px-2 text-center">
              <AlertTriangle
                className="size-3.5 text-destructive"
                strokeWidth={1.5}
              />
              <p className="truncate text-[0.6rem] text-destructive">
                Upload failed
              </p>
            </div>
          ) : null}
        </div>
      )}

      <div className="px-3 py-3">
        {hasFile && d.filename && (
          <div className="flex items-center gap-1.5">
            <p className="min-w-0 flex-1 truncate text-xs text-muted-foreground">
              {d.filename}
            </p>
            {d.fileKind && (
              <span className="shrink-0 rounded bg-muted px-1 py-0.5 text-[0.6rem] font-medium leading-none text-muted-foreground">
                {KIND_LABELS[d.fileKind]}
              </span>
            )}
          </div>
        )}
        {sizeLabel && (
          <p className="mt-0.5 text-[0.65rem] tabular-nums text-muted-foreground/70">
            {sizeLabel}
          </p>
        )}
        <Button
          variant="ghost"
          onClick={() => setFocusOpen(true)}
          className="nodrag -mx-1.5 mt-3 h-auto gap-1 rounded-md border-0 px-1.5 py-1 text-xs text-primary transition-colors hover:bg-primary/10 hover:text-primary"
        >
          Open ↗
        </Button>
      </div>

      <Handle
        type="source"
        position={Position.Right}
        className="size-4! border-2! border-card! bg-primary!"
      />
    </div>
    </NodeContextMenu>

    {/* Outside NodeContextMenu: the portaled sheet still sits in the node's React tree,
        so as a child its contextmenu/dblclick/drop events bubbled into the node card. */}
    <FileFocusView
      open={focusViewOpen}
      onOpenChange={handleFocusOpenChange}
      nodeId={id}
      title={d.title ?? ""}
      filename={d.filename}
      fileExt={d.fileExt}
      fileKind={d.fileKind}
      fileUrl={d.fileUrl}
      rawText={d.rawText}
      useLlm={d.useLlm}
      llmPrompt={d.llmPrompt}
      processedOutput={d.processedOutput}
      onPatch={(patch) => updateNodeData(id, patch)}
      onUploadingChange={setIsUploading}
    />
    </>
  );
}
