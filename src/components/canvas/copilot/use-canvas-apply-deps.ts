"use client";

import { useRef } from "react";
import { useReactFlow, useStoreApi, type NodeChange } from "@xyflow/react";
import { useQueryClient } from "@tanstack/react-query";
import { useCanvasStoreApi } from "@/components/canvas/canvas-store-provider";
import { usePlaybookRunner } from "@/components/canvas/use-playbook-runner";
import { setActiveVersionOutput } from "@/hooks/queries/node-versions";
import { saveCanvasNodesAction, savePromptOutputAction } from "@/lib/actions/nodes";
import { flowToPersisted, type AppNode } from "@/lib/canvas-nodes";
import { parseScriptNode } from "@/lib/nodes/parse-script-node";
import { fileNodeService } from "@/services/file-node.service";
import type { ApplyDeps } from "./apply-instruction";

/** Half a node card, so a node lands with its middle, not its corner, where it is put. */
const HALF_NODE = { x: 120, y: 60 };
/** How far to the left of the node it is for a new node lands: an input sits before what it feeds. */
const BESIDE_X = 360;
const START_GUIDED_FAILED = "The image-for-shot run could not start.";

/** The editor's side of the copilot's instructions (D574): the store, the viewport and the same
 *  saves a person's clicks use, gathered for applyInstruction. What each is follows the old copilot
 *  (use-copilot-chat.ts) and the canvas's image paste (canvas.tsx). */
export function useCanvasApplyDeps(canvasId: string): ApplyDeps {
  const store = useCanvasStoreApi();
  const flow = useStoreApi();
  const { setCenter, screenToFlowPosition } = useReactFlow();
  const queryClient = useQueryClient();
  // What the runner says while starting (a refusal, or the question it would ask), caught so it can
  // come back as the instruction's result. Its later narration has no place here until Task 12.
  const said = useRef<string[]>([]);
  const runner = usePlaybookRunner((text) => void said.current.push(text));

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
    // R4 — an adapter until Task 12 rewrites the runner to return its refusal: a run that did not
    // start (or only got as far as asking for a slot) comes back as what the runner said.
    startGuided: (slots) => {
      said.current = [];
      const before = store.getState().playbookRun;
      runner.startPlaybook("image-for-shot", slots);
      const run = store.getState().playbookRun;
      if (run && run !== before && (run.status === "running" || run.status === "waiting-human" || run.status === "done")) return null;
      // A run left asking for a slot cannot be answered from this panel: take it back.
      if (run && run !== before && run.status === "eliciting") store.getState().setPlaybookRun(before);
      return said.current.at(-1) ?? START_GUIDED_FAILED;
    },
    cancelGuided: () => runner.cancelRun(),
  };
}
