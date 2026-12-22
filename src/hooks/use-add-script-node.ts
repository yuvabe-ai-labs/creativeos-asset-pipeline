"use client";

import { useCallback } from "react";
import type { XYPosition } from "@xyflow/react";
import { toast } from "sonner";
import { useCanvasStoreApi } from "@/components/canvas/canvas-store-provider";
import { useCanvasEditable } from "@/components/canvas/canvas-editable-context";
import { useClientId } from "@/components/canvas/client-id-context";
import { useAddAvatarNode } from "./use-add-avatar-node";
import { castAvatarPosition, scriptKbNode } from "@/lib/avatars/canvas";
import { useCanvasId } from "@/components/canvas/canvas-id-context";
import { useRefreshScriptPeople } from "@/hooks/queries/script-people";
import { scriptsService } from "@/services/scripts.service";
import { addScriptToCanvas } from "@/lib/scripts/add-to-canvas";
import { parseScriptNode } from "@/lib/nodes/parse-script-node";
import { CURRENT_GROUPING_VERSION } from "@/lib/nodes/group-shots";

// Spec 1 §5.2 — an approved script onto the canvas: a Script node holding the script printed in
// the team's layout, parsed straight away exactly like an upload (no fan-out, as the upload path),
// with the lead's avatar attached when it has a usable one, and the rest of the cast's stacked below it,
// connected too (D479, refined by D686: every cast member's avatar counts for the shots they're in). The node holds a COPY: re-approving
// the script later never changes a node already on a canvas (spec 1 §5.4). The steps, and every
// failure path, live in `addScriptToCanvas`; this hook only wires them to the canvas. With
// `opts.into` it fills an existing empty Script node instead (the Create-canvas hand-off, D373).
export function useAddScriptNode() {
  const clientId = useClientId();
  const storeApi = useCanvasStoreApi();
  const addAvatarNode = useAddAvatarNode();
  const canEdit = useCanvasEditable();
  const refreshScriptPeople = useRefreshScriptPeople(useCanvasId());

  return useCallback(
    async (scriptId: string, position: XYPosition, opts?: { into?: string }) => {
      if (!canEdit) return; // view-only or locked by someone else: nothing is added locally
      const out = await addScriptToCanvas(scriptId, position, {
        getDetail: (id) => scriptsService.get(clientId, id),
        addScriptNode: (nodeId, pos, data) => {
          const { addNode, updateNodeData } = storeApi.getState();
          addNode("script", pos, nodeId);
          updateNodeData(nodeId, data);
        },
        attachAvatar: (avatarId, nodeId, pos) => addAvatarNode(avatarId, { position: pos, presenterOf: nodeId }),
        addCastAvatar: (avatarId, nodeId, index) => {
          const { nodes, edges } = storeApi.getState();
          const script = nodes.find((n) => n.id === nodeId);
          if (!script) return;
          addAvatarNode(avatarId, {
            position: castAvatarPosition(script.position, scriptKbNode(nodeId, nodes, edges), index),
            connectTo: nodeId,
          });
        },
        parse: (nodeId, source) => parseScriptNode(nodeId, source),
        writeParsed: (nodeId, output) =>
          storeApi.getState().updateNodeData(nodeId, { parsed: output, groupingVersion: CURRENT_GROUPING_VERSION }),
        fillScriptNode: (nodeId, data) => storeApi.getState().updateNodeData(nodeId, data),
        setParsing: (nodeId, parsing) => storeApi.getState().setScriptParsing(nodeId, parsing),
        newId: () => crypto.randomUUID(),
        toast: {
          loading: (m) => toast.loading(m),
          success: (m, opts) => void toast.success(m, opts),
          error: (m, opts) => void toast.error(m, opts),
        },
      }, opts);
      // D686 — who the new script puts in each shot, for the People lists.
      void refreshScriptPeople();
      return out;
    },
    [canEdit, clientId, storeApi, addAvatarNode, refreshScriptPeople],
  );
}
