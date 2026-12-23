"use client";

import { useCallback } from "react";
import type { XYPosition } from "@xyflow/react";
import { useCanvasStore, useCanvasStoreApi } from "@/components/canvas/canvas-store-provider";
import { useCanvasEditable } from "@/components/canvas/canvas-editable-context";
import { castAvatarPosition, leadAvatarPosition, scriptAvatarNodes, scriptKbNode } from "@/lib/avatars/canvas";

// D298 — the one way an Avatar node is added: from the gallery's tile, a drop on the canvas, or a
// drop on a Script. With `presenterOf`, it is placed under that script's Brand KB (D479; beside the
// script when it has none) and connected to it; with `connectTo`, it is connected where it was put.
// A script keeps every avatar connected to it (D687), so connecting an avatar the script already
// has is a no-op rather than a second copy of the same node.
export function useAddAvatarNode() {
  const addNode = useCanvasStore((s) => s.addNode);
  const updateNodeData = useCanvasStore((s) => s.updateNodeData);
  const connectNodes = useCanvasStore((s) => s.connectNodes);
  const storeApi = useCanvasStoreApi();
  const canEdit = useCanvasEditable();

  return useCallback(
    (avatarId: string, opts: { position: XYPosition; presenterOf?: string; connectTo?: string }) => {
      if (!canEdit) return; // view-only or locked by someone else
      const { nodes, edges } = storeApi.getState();
      let position = opts.position;
      const scriptId = opts.presenterOf ?? opts.connectTo;
      const already = scriptId ? scriptAvatarNodes(scriptId, nodes, edges) : [];
      if (already.some((a) => a.avatarId === avatarId)) return;
      if (opts.presenterOf) {
        const script = nodes.find((n) => n.id === opts.presenterOf);
        if (script) {
          // The lead's slot first; once taken, the next card down the stack (D479).
          const kb = scriptKbNode(script.id, nodes, edges);
          position = already.length === 0
            ? leadAvatarPosition(script.position, kb)
            : castAvatarPosition(script.position, kb, already.length - 1);
        }
      }
      const nodeId = crypto.randomUUID();
      addNode("avatar", position, nodeId);
      updateNodeData(nodeId, { avatarId });
      if (scriptId) connectNodes(nodeId, scriptId);
    },
    [canEdit, addNode, updateNodeData, connectNodes, storeApi],
  );
}
