"use client";

import { useReactFlow, useStoreApi, type NodeChange } from "@xyflow/react";
import { useQueryClient } from "@tanstack/react-query";
import { useCanvasStoreApi } from "@/components/canvas/canvas-store-provider";
import { usePlaybookRunner } from "@/components/canvas/use-playbook-runner";
import { setActiveVersionOutput } from "@/hooks/queries/node-versions";
import { saveCanvasNodesAction, savePromptOutputAction } from "@/lib/actions/nodes";
import type { GuidedNote } from "@/lib/canvas-copilot/instructions";
import { flowToPersisted, type AppNode } from "@/lib/canvas-nodes";
import { parseScriptNode } from "@/lib/nodes/parse-script-node";
import { fileNodeService } from "@/services/file-node.service";
import type { ApplyDeps } from "./apply-instruction";

/** Half a node card, so a node lands with its middle, not its corner, where it is put. */
const HALF_NODE = { x: 120, y: 60 };
/** How far to the left of the node it is for a new node lands: an input sits before what it feeds. */
const BESIDE_X = 360;

/** The editor's side of the copilot's instructions (D603): the store, the viewport and the same
 *  saves a person's clicks use, gathered for applyInstruction. What each is follows the old copilot
 *  and the canvas's image paste (canvas.tsx). The guided run's runner lives here too: what it does
 *  after a person's step reaches the thread through `onNote` (D604). */
export function useCanvasApplyDeps(canvasId: string, onNote: (note: GuidedNote) => void): ApplyDeps {
  const store = useCanvasStoreApi();
  const flow = useStoreApi();
  const { setCenter, screenToFlowPosition } = useReactFlow();
  const queryClient = useQueryClient();
  const runner = usePlaybookRunner(onNote);

  // The middle of the canvas on screen, right of the docked copilot.
  const viewportCentre = () => {
    const rect = flow.getState().domNode?.getBoundingClientRect();
    const middle = rect
      ? { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }
      : { x: window.innerWidth / 2, y: window.innerHeight / 2 };
    const at = screenToFlowPosition(middle);
    return { x: at.x - HALF_NODE.x, y: at.y - HALF_NODE.y };
  };

  return {
    store,
    canvasId,
    position: (near) => {
      const node = near ? store.getState().nodes.find((n) => n.id === near) : undefined;
      return node ? { x: node.position.x - BESIDE_X, y: node.position.y } : viewportCentre();
    },
    // Select it alone and glide to it, as the old copilot's highlightNode and setCenter did.
    reveal: (nodeId) => {
      const { nodes, onNodesChange } = store.getState();
      const node = nodes.find((n) => n.id === nodeId);
      if (!node) return;
      const changes: NodeChange<AppNode>[] = [
        ...nodes.filter((n) => n.selected && n.id !== nodeId).map((n) => ({ type: "select" as const, id: n.id, selected: false })),
        { type: "select", id: nodeId, selected: true },
      ];
      onNodesChange(changes);
      void setCenter(node.position.x + HALF_NODE.x, node.position.y + HALF_NODE.y, { zoom: 1, duration: 500 });
    },
    savePromptOutput: async (nodeId, text) => {
      await savePromptOutputAction(nodeId, text);
    },
    setVersionOutput: (nodeId, text) => setActiveVersionOutput(queryClient, nodeId, text),
    saveNodesNow: async () => {
      await saveCanvasNodesAction(canvasId, store.getState().nodes.map(flowToPersisted));
    },
    importImage: async (nodeId, url) => {
      const r = await fileNodeService.pickFromUrl(nodeId, { imageUrl: url });
      return { fileUrl: r.fileUrl, filename: r.filename, fileExt: r.fileExt, fileKind: "image" };
    },
    parseScript: (nodeId, source) => parseScriptNode(nodeId, source),
    startGuided: (slots) => runner.startPlaybook("image-for-shot", slots),
    cancelGuided: () => runner.cancelRun(),
  };
}
