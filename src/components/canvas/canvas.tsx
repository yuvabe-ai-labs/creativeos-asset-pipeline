"use client";

import "@xyflow/react/dist/style.css";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";

import {
  Background,
  BackgroundVariant,
  Controls,
  ReactFlow,
  ReactFlowProvider,
  SelectionMode,
  type Connection,
  type Edge,
  type NodeMouseHandler,
  type NodeTypes,
  type OnBeforeDelete,
  type XYPosition,
} from "@xyflow/react";
import { useShallow } from "zustand/react/shallow";
import { toast } from "sonner";
import { handDrawnRefusal } from "@/lib/canvas-copilot/connection-rules";
import { canDuplicateNode, flowToPersisted, type AppNode } from "@/lib/canvas-nodes";
import { addNodeRefusal } from "@/lib/editor/rules";
import { saveCanvasNodesAction } from "@/lib/actions/nodes";
import { readClipboardImage, clipboardHasImage } from "@/lib/nodes/clipboard-image";
import { fileNodeService } from "@/services/file-node.service";
import { AvatarNode } from "@/components/nodes/avatar-node";
import { ProductNode } from "@/components/nodes/product-node";
import { LocationNode } from "@/components/nodes/location-node";
import { ScriptNode } from "@/components/nodes/script-node";
import { KBNode } from "@/components/nodes/kb-node";
import { FileNode } from "@/components/nodes/file-node";
import { TextNode } from "@/components/nodes/text-node";
import { PromptNode } from "@/components/nodes/prompt-node";
import { ShotNode } from "@/components/nodes/shot-node";
import { MultishotNode } from "@/components/nodes/multishot-node";
import { MultishotPromptNode } from "@/components/nodes/multishot-prompt-node";
import { ClientReviewNode } from "@/components/nodes/client-review-node";
import { useClientFeedback } from "@/components/canvas/client-feedback-drawer/client-feedback-context";
import { soleClientReviewId } from "@/lib/client-review/rules";
import { DrawNode } from "@/components/nodes/draw-node";
import { ImageGenNode } from "@/components/nodes/image-gen-node";
import { CompositeNode } from "@/components/nodes/composite-node";
import { VideoPromptNode } from "@/components/nodes/video-prompt-node";
import { VideoGenNode } from "@/components/nodes/video-gen-node";
import { DubbingNode } from "@/components/nodes/dubbing-node";
import { EditorNode } from "@/components/nodes/editor-node";
import { PostNode } from "@/components/nodes/post-node";
import { useCanvasStore, useCanvasStoreApi } from "./canvas-store-provider";
import { useAnyFocusViewOpen } from "@/hooks/use-focus-view-open";
import { CanvasAutosave } from "./canvas-autosave";
import { ConnectionBadge } from "./connection-badge";
import { QuickAddMenu } from "./quick-add-menu";
import { mnemonicToType, isEditableTarget } from "@/lib/canvas-node-options";
import { highlightedEdgeIds } from "@/lib/canvas/connection-focus";
import { reroutedMembers } from "@/lib/canvas/shot-collapse";
import { useShotCollapse } from "./use-shot-collapse";
import { ShotHiddenCountProvider } from "./shot-collapse-context";
import { CollapseShotsPanel } from "./collapse-shots-panel";
import { useCanvasLock } from "@/hooks/use-canvas-lock";
import { ClientPermissionsProvider, useClientPermissions } from "@/components/permissions/client-permissions";
import { useCanvasApprovalSync } from "./use-canvas-approval-sync";
import { useCanvasCostLiveUpdates } from "@/hooks/queries/canvas-cost";
import { usePrefetchNodeVersions, useNodeVersionsLiveSync } from "@/hooks/queries/node-versions";
import { usePrefetchNodeUpstream } from "@/hooks/queries/node-upstream";
import { useLoadPictureNames, useNameUpload } from "@/hooks/queries/picture-names";
import { useLoadScriptPeople } from "@/hooks/queries/script-people";
import { CanvasEditableProvider } from "./canvas-editable-context";
import { AutosaveFlushProvider } from "./autosave-flush-context";
import { CanvasIdProvider } from "./canvas-id-context";
import { ClientIdProvider, ClientSlugProvider } from "./client-id-context";
import { GenerationTray } from "./generation-tray";
import { CanvasCopilot } from "./copilot/canvas-copilot";
import { CopilotDockProvider, useCopilotFoldShortcut } from "./copilot/copilot-dock-context";
import { askBlockedLine, isInsideCopilotDock } from "@/lib/canvas-copilot/panel";
import { LockBanner } from "./lock-banner";
import { DeleteConfirmDialog } from "./delete-confirm-dialog";
import { useDeleteConfirmation } from "@/hooks/use-delete-confirmation";
import { CanvasKBStatus, CanvasKBBadge } from "./canvas-kb-status";
import { GalleryDrawerIntegration } from "./gallery-drawer-integration";
import { AddScriptFromUrl } from "./add-script-from-url";
import { ReviewDrawer } from "./review-drawer/review-drawer";
import type { GalleryPaneDropHandlers } from "@/hooks/use-gallery-pane-drop";
import type { ClientKBJobRow } from "@/lib/db/types";

// Register custom node types once (stable reference — never inline this object).
const nodeTypes: NodeTypes = {
  script: ScriptNode,
  kb: KBNode,
  avatar: AvatarNode,
  product: ProductNode,
  location: LocationNode,
  file: FileNode,
  text: TextNode,
  prompt: PromptNode,
  shot: ShotNode,
  multishot: MultishotNode,
  "multishot-prompt": MultishotPromptNode,
  draw: DrawNode,
  "image-gen": ImageGenNode,
  composite: CompositeNode,
  "video-prompt": VideoPromptNode,
  "video-gen": VideoGenNode,
  dubbing: DubbingNode,
  editor: EditorNode,
  post: PostNode,
  "client-review": ClientReviewNode,
};

// The node types whose focus view opens on a version history — what hovering one prefetches.
const VERSIONED_NODE_TYPES = new Set([
  "dubbing",
  "prompt",
  "multishot-prompt",
  "image-gen",
  "composite",
  "video-prompt",
  "video-gen",
]);
// How long the pointer must rest on a node before its versions are prefetched.
const HOVER_PREFETCH_DELAY_MS = 200;
// How far out the canvas zooms: 20%, so a canvas of many nodes fits on one screen.
const MIN_ZOOM = 0.2;

export function Canvas({
  canvasId,
  clientId,
  clientSlug,
  initialKBJob,
  hasActiveKB,
  initialDriveRootFolder,
}: {
  canvasId: string;
  clientId: string;
  clientSlug: string;
  initialKBJob: ClientKBJobRow | null;
  hasActiveKB: boolean;
  initialDriveRootFolder: { id: string; name: string } | null;
  // No `reviewMode` prop: D161's "entering to review does not take the edit lock" is
  // DEFERRED (see the ADR log), so the canvas no longer needs to know how it was entered —
  // every entry takes the lock, as before. `?review=1` still opens the review drawer, but
  // that is wired in the page via ReviewDrawerProvider, not here.
  // No `focusNodeId` prop either: R9.3's `?node=` pointer is read from the live URL inside
  // ReviewDrawer. A prop is a snapshot, and a same-canvas inbox link does not remount this
  // subtree, so the snapshot went stale and the second asset never opened.
}) {
  // One subscription, shallow-compared, so the component only re-renders when
  // these slices actually change.
  const {
    nodes,
    edges,
    onNodesChange,
    onEdgesChange,
    onConnect,
    addNode,
    connectNodes,
    duplicateNode,
    duplicateNodes,
    updateNodeData,
    deleteNode,
  } = useCanvasStore(
    useShallow((s) => ({
      nodes: s.nodes,
      edges: s.edges,
      onNodesChange: s.onNodesChange,
      onEdgesChange: s.onEdgesChange,
      onConnect: s.onConnect,
      addNode: s.addNode,
      connectNodes: s.connectNodes,
      duplicateNode: s.duplicateNode,
      duplicateNodes: s.duplicateNodes,
      updateNodeData: s.updateNodeData,
      deleteNode: s.deleteNode,
    })),
  );

  const storeApi = useCanvasStoreApi();

  // A node focus view is a modal surface over the canvas. Its sheet is portaled to
  // <body>, so the canvas's document-level shortcuts (React Flow's Delete/Backspace
  // included) keep firing behind it unless we explicitly stand down.
  const anyFocusViewOpen = useAnyFocusViewOpen();

  // Spec §5: without Generate (the edit action) the canvas is view only: no lock, no dragging or connecting, no add menu, fields render plain (everything below reads canEdit). The answers are worked out here once; nodes read them from ClientPermissionsProvider.
  const permissions = useClientPermissions(clientId);
  const { canEdit, viewOnly, heldByName, lockRole, canTakeOver, sessionId, takeOver, reportLockLost } =
    useCanvasLock(canvasId, { acquire: permissions.edit });
  // D606 — the docked copilot asks and acts only for a person with Generate, in the session that
  // holds the canvas; anyone else reads its thread and is told why (spec §4.5). Ctrl+Space folds it.
  const canAsk = permissions.generate && canEdit;
  const whyNotAsk = askBlockedLine({ generate: permissions.generate, canEdit, viewOnly, heldByName, lock: lockRole });
  useCopilotFoldShortcut(canvasId);

  // R8.3: keep every node's ApprovalBadge live while the canvas is open, so a reviewer's
  // decision made elsewhere lands here without a reload.
  useCanvasApprovalSync(canvasId);
  // D620 — the card names of the canvas's unnamed pictures: one request for the whole canvas.
  useLoadPictureNames(canvasId);
  // D687 — who each script puts in each shot: one request for the whole canvas.
  useLoadScriptPeople(canvasId);
  const nameUpload = useNameUpload(canvasId);
  // Every cost figure on the canvas reads one shared query; this is its one live refresh.
  useCanvasCostLiveUpdates(canvasId, (nodeId) =>
    storeApi.getState().nodes.some((n) => n.id === nodeId),
  );
  // Read the latest canEdit from event handlers/closures without re-subscribing them.
  const canEditRef = useRef(canEdit);
  useLayoutEffect(() => {
    canEditRef.current = canEdit;
  });

  // Confirm every node deletion (context menu + keyboard) through one dialog.
  const { onBeforeDelete: confirmDelete, dialogProps: deleteDialog } =
    useDeleteConfirmation();
  const onBeforeDelete = useCallback<OnBeforeDelete<AppNode>>(
    (payload) => {
      if (!canEditRef.current) return Promise.resolve(false); // read-only: no deletion
      return confirmDelete(payload);
    },
    [confirmDelete],
  );

  const nodesRef = useRef(nodes);
  useEffect(() => {
    nodesRef.current = nodes;
  }, [nodes]);

  // Cached version lists stay honest while their views are closed: one that the live channel
  // says has changed is dropped, so the next open reads it fresh.
  useNodeVersionsLiveSync({
    isOnCanvas: (nodeId) => storeApi.getState().nodes.some((n) => n.id === nodeId),
    openFocusViewIds: () => storeApi.getState().openFocusViewIds,
  });

  // Resting on a node starts loading its version history, so its focus view usually opens on
  // data that is already there. An Image Gen view also shows its connected Prompt's text, so
  // that prompt's versions come along. Only after the pointer settles — sweeping across a
  // canvas must not fire a read per node passed over — and a no-op for anything freshly cached.
  const prefetchNodeVersions = usePrefetchNodeVersions();
  const prefetchNodeUpstream = usePrefetchNodeUpstream();
  const hoverTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onNodeMouseEnter = useCallback<NodeMouseHandler<AppNode>>(
    (_event, node) => {
      if (!node.type || !VERSIONED_NODE_TYPES.has(node.type)) return;
      if (hoverTimer.current) clearTimeout(hoverTimer.current);
      hoverTimer.current = setTimeout(() => {
        hoverTimer.current = null;
        void prefetchNodeVersions(node.id);
        // A Video Gen view also opens on its connected inputs. Shown only until its own
        // post-flush read confirms them (see useNodeUpstream).
        if (node.type === "video-gen") void prefetchNodeUpstream(node.id);
        if (node.type !== "image-gen") return;
        const { nodes: all, edges: wires } = storeApi.getState();
        const prompt = all.find(
          (n) => n.type === "prompt" && wires.some((e) => e.source === n.id && e.target === node.id),
        );
        if (prompt) void prefetchNodeVersions(prompt.id);
      }, HOVER_PREFETCH_DELAY_MS);
    },
    [prefetchNodeVersions, prefetchNodeUpstream, storeApi],
  );
  const onNodeMouseLeave = useCallback(() => {
    if (hoverTimer.current) clearTimeout(hoverTimer.current);
    hoverTimer.current = null;
  }, []);
  useEffect(
    () => () => {
      if (hoverTimer.current) clearTimeout(hoverTimer.current);
    },
    [],
  );

  const rfRef = useRef<{
    screenToFlowPosition: (pos: { x: number; y: number }) => XYPosition;
  } | null>(null);
  // Populated by GalleryDrawerIntegration (which sits inside ReactFlowProvider
  // and can call useReactFlow); wired onto <ReactFlow>'s onDragOver/onDrop below
  // so pane-level gallery drops go through React's synthetic event system, same
  // as node-level drops — required for stopPropagation to actually prevent both
  // from firing on one drop.
  const galleryPaneDropRef = useRef<GalleryPaneDropHandlers>({
    onDragOver: () => {},
    onDrop: () => {},
  });
  const [quickAdd, setQuickAdd] = useState<{
    screenX: number;
    screenY: number;
    flowPos: XYPosition;
  } | null>(null);
  const [canPaste, setCanPaste] = useState(false);
  // Last pointer position over the pane (screen coords) — where keyboard-opened
  // palette and instant mnemonics place the new node.
  const lastPointer = useRef<{ x: number; y: number } | null>(null);
  const quickAddOpenRef = useRef(false);
  useEffect(() => {
    quickAddOpenRef.current = quickAdd !== null;
  }, [quickAdd]);

  const { openFeedback } = useClientFeedback();
  const handleAddNode = useCallback(
    (type: string, position: XYPosition) => {
      // D495 — "Open Client review": the canvas's one review node opens instead of a second.
      const existingReview = type === "client-review" ? soleClientReviewId(nodesRef.current) : null;
      if (existingReview) {
        openFeedback(existingReview, { fly: true });
        return;
      }
      // D388 / D495 — one Editor and one Client review node per canvas, from the palette and the
      // bare key alike.
      const refusal = addNodeRefusal(type, nodesRef.current);
      if (refusal) {
        toast.error(refusal);
        return;
      }
      const newNodeId = crypto.randomUUID();
      addNode(type, position, newNodeId);
      if (type === "script") {
        const kbNode = nodesRef.current.find((n) => n.type === "kb");
        if (kbNode) connectNodes(kbNode.id, newNodeId);
      }
    },
    [addNode, connectNodes, openFeedback],
  );

  // Paste an image from the clipboard as a new File node at the cursor. Persist the
  // node first (replace-all upsert) so the /file route finds it (dodges the autosave race).
  const handlePasteImage = useCallback(
    async (flowPos: XYPosition) => {
      if (!canEditRef.current) return; // read-only: no mutations
      const img = await readClipboardImage();
      if (!img) {
        toast.error("Couldn't read an image from the clipboard.");
        return;
      }
      const newNodeId = crypto.randomUUID();
      addNode("file", flowPos, newNodeId);
      try {
        await saveCanvasNodesAction(
          canvasId,
          storeApi.getState().nodes.map(flowToPersisted),
        );
        const file = new File([img.blob], img.filename, { type: img.blob.type });
        const result = await fileNodeService.upload(newNodeId, file);
        if (!result.fileUrl) throw new Error("Upload failed");
        updateNodeData(newNodeId, {
          filename: result.filename,
          fileExt: result.fileExt,
          fileKind: result.fileKind,
          fileUrl: result.fileUrl,
          fileSizeBytes: result.fileSizeBytes,
          imageWidth: result.imageWidth,
          imageHeight: result.imageHeight,
        });
        nameUpload(newNodeId, { fileKind: result.fileKind, fileUrl: result.fileUrl, filename: result.filename });
        toast.success("Image pasted");
      } catch (e) {
        deleteNode(newNodeId);
        toast.error(e instanceof Error ? e.message : "Couldn't paste image");
      }
    },
    [addNode, updateNodeData, deleteNode, canvasId, storeApi],
  );

  const openQuickAddAt = useCallback((screenX: number, screenY: number) => {
    if (!canEditRef.current) return; // read-only: no add menu
    if (!rfRef.current) return;
    const flowPos = rfRef.current.screenToFlowPosition({ x: screenX, y: screenY });
    setQuickAdd({ screenX, screenY, flowPos });
    setCanPaste(false);
    void clipboardHasImage().then(setCanPaste);
  }, []);

  // Returns the last recorded pointer position, or the viewport center when the
  // user hasn't moved the mouse over the canvas yet (e.g. right after page load).
  const pointerOrCenter = useCallback(
    () => lastPointer.current ?? { x: window.innerWidth / 2, y: window.innerHeight / 2 },
    [],
  );

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (!canEditRef.current) return; // read-only: no keyboard mutations
      // Keys pressed in the docked copilot are its own (D606): typing, or Undo focused, never
      // duplicates, adds or opens the palette. React Flow's Delete is kept off it by `nokey`.
      if (isInsideCopilotDock(e.target)) return;
      // A focus view owns the keyboard while it's open — read the store here rather than
      // closing over it, so the listener never re-subscribes and never goes stale.
      if (storeApi.getState().openFocusViewIds.length > 0) return;
      // Duplicate (existing behavior) — modified key, fires regardless of focus.
      if ((e.ctrlKey || e.metaKey) && e.key === "d") {
        e.preventDefault();
        const selectedIds = nodesRef.current
          .filter((n) => n.selected && canDuplicateNode(n.type))
          .map((n) => n.id);
        void duplicateNodes(selectedIds, canvasId);
        return;
      }

      // The following shortcuts must not fire while typing or while the palette
      // is already open (its input owns the keystrokes).
      if (isEditableTarget(document.activeElement)) return;
      if (quickAddOpenRef.current) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      // "/" opens the palette at the last pointer position (or viewport center).
      if (e.key === "/") {
        const p = pointerOrCenter();
        e.preventDefault();
        openQuickAddAt(p.x, p.y);
        return;
      }

      // Bare mnemonic letter → instant create at the last pointer position (or viewport center).
      const type = mnemonicToType(e.key);
      if (type) {
        const p = pointerOrCenter();
        if (!rfRef.current) return;
        e.preventDefault();
        handleAddNode(type, rfRef.current.screenToFlowPosition({ x: p.x, y: p.y }));
      }
    };
    document.addEventListener("keydown", handler);
    return () => document.removeEventListener("keydown", handler);
  }, [duplicateNode, duplicateNodes, canvasId, openQuickAddAt, handleAddNode, pointerOrCenter, storeApi]);

  const isValidConnection = useCallback(
    (connection: Connection | Edge) => {
      const source = nodes.find((n) => n.id === connection.source);
      const target = nodes.find((n) => n.id === connection.target);
      if (!source || !target) return false;
      return handDrawnRefusal(source, target, nodes, edges) === null;
    },
    [nodes, edges],
  );

  // Render Script -> Shot edges dashed: they are lineage/provenance (D21), NOT live
  // data flow. Derived from node types so it survives reload without a schema change.
  const nodeTypeById = useMemo(() => {
    const m = new Map<string, string | undefined>();
    for (const n of nodes) m.set(n.id, n.type);
    return m;
  }, [nodes]);
  // Selecting a node highlights everything that feeds it, all the way up the chain, plus its
  // own outgoing connections; selecting a connection highlights just that one. Nothing else
  // changes — a lit connection keeps its layer, so it still runs behind the nodes it passes.
  const highlighted = useMemo(() => highlightedEdgeIds(nodes, edges), [nodes, edges]);
  // D387 — collapsed shots: their own nodes hidden, lines to them redrawn to the Shot.
  const collapse = useShotCollapse(nodes, edges);
  const displayEdges = useMemo(
    () =>
      collapse.edges.map((e) => {
        const lineage =
          nodeTypeById.get(e.source) === "script" && nodeTypeById.get(e.target) === "shot";
        // A redrawn line lights up when any connection it stands for does.
        const members = reroutedMembers(e);
        const lit = highlighted.has(e.id) || members.some((id) => highlighted.has(id));
        if (members.length > 0) {
          return {
            ...e,
            labelStyle: { fill: "var(--muted-foreground)", fontSize: 11, fontWeight: 500 },
            labelBgStyle: { fill: "var(--card)", stroke: "var(--border)" },
            labelBgPadding: [6, 3] as [number, number],
            labelBgBorderRadius: 4,
            style: { ...e.style, ...(lit ? { stroke: "var(--primary)", strokeWidth: 2 } : null) },
          };
        }
        if (!lineage && !lit) return e;
        return {
          ...e,
          animated: lineage || e.animated,
          style: {
            ...e.style,
            ...(lineage ? { strokeDasharray: "6 4", stroke: "var(--muted-foreground)" } : null),
            ...(lit ? { stroke: "var(--primary)", strokeWidth: 2 } : null),
          },
        };
      }),
    [collapse.edges, nodeTypeById, highlighted],
  );

  return (
    <ReactFlowProvider>
    <ClientIdProvider value={clientId}>
    <ClientPermissionsProvider value={permissions}>
    <ClientSlugProvider value={clientSlug}>
    <CanvasIdProvider value={canvasId}>
    <CanvasEditableProvider value={canEdit}>
    <AutosaveFlushProvider>
    <ShotHiddenCountProvider value={collapse.hiddenCounts}>
    <div className="absolute inset-0 flex bg-[var(--neutral-50)]">
    <CopilotDockProvider>
    <CanvasCopilot canvasId={canvasId} clientSlug={clientSlug} sessionId={sessionId} canAsk={canAsk} whyNot={whyNotAsk} />
    {/* Inert while a node's detail panel is open (spec §6.1): the overlay already blocks the pointer,
        and this stops Tab from the copilot (a trap-focus panel leaves it reachable) landing on the
        canvas, where React Flow's arrow keys would move a node. Only this column: the dock stays
        live, and the panel itself is portaled to <body>. */}
    <div className="relative min-w-0 flex-1" inert={anyFocusViewOpen}>
      <CanvasAutosave
        canvasId={canvasId}
        sessionId={sessionId}
        canEdit={canEdit}
        onLockLost={reportLockLost}
      />

      <ConnectionBadge />

      {/* Headless KB status subscriber — drives kbStatus in the canvas store */}
      <CanvasKBStatus clientId={clientId} initialJob={initialKBJob} hasActiveKB={hasActiveKB} />

      {/* D373 — adds the approved script this canvas was created for (?addScript) */}
      <AddScriptFromUrl />

      {/* Top-right overlay: KB badge */}
      <div className="absolute right-4 top-4 z-10 flex items-center gap-2">
        <CanvasKBBadge />
      </div>

      {/* Gallery drawer + its canvas integrations (G shortcut, pane drop). */}
      <GalleryDrawerIntegration
        canvasId={canvasId}
        clientId={clientId}
        initialDriveRootFolder={initialDriveRootFolder}
        paneDropRef={galleryPaneDropRef}
      />

      {/* D163: review drawer. Mounted here (inside ReactFlowProvider and the canvas store)
          because its rows fly the canvas to a node — the same navigation the generation
          tray performs. Non-modal, so it stays put under a focus view (R6.11). */}
      <ReviewDrawer canvasId={canvasId} />

      {/* D309: client feedback drawer — opened by clicking a Client review node. Non-modal
          and right-side like the review drawer, so feedback and the canvas share the screen. */}

      {!canEdit && (
        <LockBanner viewOnly={viewOnly} heldByName={heldByName} canTakeOver={canTakeOver} onTakeOver={takeOver} />
      )}

      <DeleteConfirmDialog {...deleteDialog} />

      {quickAdd && (
        <QuickAddMenu
          screenX={quickAdd.screenX}
          screenY={quickAdd.screenY}
          flowPos={quickAdd.flowPos}
          onSelect={(type) => handleAddNode(type, quickAdd.flowPos)}
          onClose={() => { setQuickAdd(null); setCanPaste(false); }}
          canPasteImage={canPaste}
          onPasteImage={() => handlePasteImage(quickAdd.flowPos)}
        />
      )}

      <ReactFlow
        nodes={collapse.nodes}
        edges={displayEdges}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onNodeMouseEnter={onNodeMouseEnter}
        onNodeMouseLeave={onNodeMouseLeave}
        onConnect={onConnect}
        isValidConnection={isValidConnection}
        nodeTypes={nodeTypes}
        nodesDraggable={canEdit}
        nodesConnectable={canEdit}
        edgesReconnectable={canEdit}
        onBeforeDelete={onBeforeDelete}
        // null tears React Flow's document keydown listener down entirely (useKeyPress
        // no-ops on a null keyCode) rather than us swallowing the event after the fact.
        deleteKeyCode={canEdit && !anyFocusViewOpen ? ["Backspace", "Delete"] : null}
        selectionOnDrag
        selectionMode={SelectionMode.Partial}
        selectionKeyCode={null}
        panOnScroll
        panOnDrag={[1]}
        defaultViewport={{ x: 0, y: 0, zoom: 1 }}
        // React Flow's default floor is 0.5, too close to see a large canvas whole.
        minZoom={MIN_ZOOM}
        proOptions={{ hideAttribution: true }}
        className="!bg-transparent"
        onInit={(instance) => {
          rfRef.current = instance;
        }}
        onPointerMove={(e) => {
          lastPointer.current = { x: e.clientX, y: e.clientY };
        }}
        onDragOver={(e) => galleryPaneDropRef.current.onDragOver(e)}
        onDrop={(e) => galleryPaneDropRef.current.onDrop(e)}
        onPaneContextMenu={(e) => {
          e.preventDefault();
          openQuickAddAt(e.clientX, e.clientY);
        }}
        onSelectionContextMenu={(e, selectedNodes) => {
          // The NodesSelection overlay sits above nodes (and above the bare pane)
          // and intercepts contextmenu events after drag-select. Temporarily hide
          // it so elementFromPoint finds what's underneath, then re-dispatch there
          // so its ContextMenuTrigger fires — NodeContextMenu reads live selection
          // state and shows batched Duplicate/Delete for the whole selection.
          //
          // dispatchEvent only bubbles UP from the given target, so when the click
          // landed on a node we must re-dispatch on that exact deep element (not
          // e.g. the outer .react-flow__node wrapper) so the bubble path still
          // passes through ContextMenuTrigger's own listener div partway up.
          //
          // A right-click on empty space *inside* the selection box has no node
          // underneath at all — elementFromPoint resolves to the bare pane, whose
          // own onPaneContextMenu would open the quick-add palette instead. Fall
          // back to dispatching directly on a selected node's trigger div.
          e.preventDefault();
          const overlay = e.target as HTMLElement;
          overlay.style.pointerEvents = "none";
          const underneath = document.elementFromPoint(e.clientX, e.clientY);
          overlay.style.pointerEvents = "";
          const target = underneath?.closest(".react-flow__node")
            ? underneath
            : selectedNodes[0]
              ? document.querySelector(
                  `.react-flow__node[data-id="${selectedNodes[0].id}"] [data-slot="context-menu-trigger"]`,
                )
              : null;
          target?.dispatchEvent(
            new MouseEvent("contextmenu", {
              bubbles: true,
              cancelable: true,
              clientX: e.clientX,
              clientY: e.clientY,
              screenX: e.screenX,
              screenY: e.screenY,
            }),
          );
        }}
        onPaneClick={() => { setQuickAdd(null); setCanPaste(false); }}
      >
        <Background
          variant={BackgroundVariant.Dots}
          gap={48}
          size={2}
          color="rgba(148,163,184,0.45)"
        />
        <Controls showInteractive={false} />
        <CollapseShotsPanel shotIds={collapse.shotIds} collapsedCount={collapse.collapsedCount} />
      </ReactFlow>

      <GenerationTray canvasId={canvasId} />
    </div>
    </CopilotDockProvider>
    </div>
    </ShotHiddenCountProvider>
    </AutosaveFlushProvider>
    </CanvasEditableProvider>
    </CanvasIdProvider>
    </ClientSlugProvider>
    </ClientPermissionsProvider>
    </ClientIdProvider>
    </ReactFlowProvider>
  );
}
