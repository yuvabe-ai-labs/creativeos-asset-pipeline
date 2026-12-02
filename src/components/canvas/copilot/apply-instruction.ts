import type { XYPosition } from "@xyflow/react";
import { isNodeGenerating, type CanvasStore } from "@/lib/canvas-store";
import type { AppNode, FileNodeData } from "@/lib/canvas-nodes";
import type { CanvasInstruction, InstructionResult } from "@/lib/canvas-copilot/instructions";
import { fieldOf, promptText, shotAction, shotActionPatch, type ChangeableField } from "@/lib/canvas-copilot/fields";
import { connectionRefusal } from "@/lib/canvas-copilot/connection-rules";
import { planConnections } from "@/lib/canvas-copilot/targets";
import type { ThreadMessage } from "@/lib/journey/thread/schema";
import { CURRENT_GROUPING_VERSION } from "@/lib/nodes/group-shots";
import type { ParseResult } from "@/lib/nodes/parse-script-node";

// The browser's half of the canvas copilot (D603): the server streams small instructions, and
// this carries each one out through the same store actions a person's clicks use, so saving, the
// lock and the page's display work unchanged. Every side effect outside the store is injected, so
// the panel wires real ones and the tests fake them. What each kind does is the old copilot's
// recipe (its use-copilot-chat.ts, since removed) and the canvas's image paste (canvas.tsx), moved here.

export type ApplyDeps = {
  store: CanvasStore; // useCanvasStoreApi()
  canvasId: string;
  position: (near?: string) => XYPosition; // placeNewNode near a node, else viewport centre
  reveal: (nodeId: string) => void; // setCenter + select, as the old highlightNode
  savePromptOutput: (nodeId: string, text: string) => Promise<void>; // savePromptOutputAction
  setVersionOutput: (nodeId: string, text: string) => void; // as useSetActiveVersionOutput does
  saveNodesNow: () => Promise<void>; // saveCanvasNodesAction(canvasId, nodes.map(flowToPersisted))
  importImage: (nodeId: string, url: string) => Promise<Partial<FileNodeData>>; // fileNodeService.pickFromUrl
  parseScript: (nodeId: string, source: string) => Promise<ParseResult>; // parseScriptNode
  startGuided: (slots: Record<string, string | string[]>) => string | null; // a refusal, or null
  cancelGuided: () => void;
};

type SetField = Extract<CanvasInstruction, { kind: "set_field" }>;

const MAX_REASON = 300; // instructionResultSchema's cap
const OK: InstructionResult = { ok: true };
export const NODE_GONE = "That node is no longer on the canvas.";
export const CHANGED_SINCE = "It has changed since.";
export const CHANGED_WHILE_WORKING = "It changed while I was working; ask again.";

const fail = (reason: string): InstructionResult => ({ ok: false, reason: reason.slice(0, MAX_REASON) });
/** A thrown error as a result, within the schema's cap. */
export const failFrom = (e: unknown) => fail(e instanceof Error && e.message ? e.message : "Something went wrong on the canvas.");
const nodeById = (store: CanvasStore, id: string): AppNode | undefined =>
  store.getState().nodes.find((n) => n.id === id);

/** Carry out one instruction. Never throws: a failure comes back as its reason. */
export async function applyInstruction(i: CanvasInstruction, deps: ApplyDeps): Promise<InstructionResult> {
  try {
    return await run(i, deps);
  } catch (e) {
    return failFrom(e);
  }
}

/** Put a copilot's field change back. Only while the field still holds what the copilot wrote. */
export async function undoInstruction(i: SetField, deps: ApplyDeps): Promise<InstructionResult> {
  try {
    if (!nodeById(deps.store, i.nodeId)) return fail(NODE_GONE);
    if (currentFieldValue(i, deps.store) !== i.after) return fail(CHANGED_SINCE);
    return await writeField(i.nodeId, i.field, i.before, deps);
  } catch (e) {
    return failFrom(e);
  }
}

/** What a node's field holds, or null when the node is gone or has no such text field. */
function fieldValue(node: AppNode | undefined, field: ChangeableField): string | null {
  if (!node || fieldOf(node.type) !== field) return null;
  const data = node.data as Record<string, unknown>;
  return field === "shot.action" ? shotAction(data) : promptText(data.parsed);
}

/** What the field holds now, or null when the node is gone or the field is not text. */
export function currentFieldValue(i: SetField, store: CanvasStore): string | null {
  return fieldValue(nodeById(store, i.nodeId), i.field);
}

/** The key fieldValuesOf files a node's field under. */
export const fieldKey = (nodeId: string, field: ChangeableField) => `${nodeId}:${field}`;

/** What each wanted field holds now, by fieldKey (null when the node is gone), in one pass over the
 *  nodes and none when nothing is wanted. Strings, so a shallow compare sees a drag as no change. */
export function fieldValuesOf(nodes: AppNode[], wanted: ReadonlyMap<string, ChangeableField[]>): Record<string, string | null> {
  const out: Record<string, string | null> = {};
  if (wanted.size === 0) return out;
  for (const [id, fields] of wanted) for (const f of fields) out[fieldKey(id, f)] = null;
  for (const node of nodes) {
    const fields = wanted.get(node.id);
    if (fields) for (const f of fields) out[fieldKey(node.id, f)] = fieldValue(node, f);
  }
  return out;
}

/** The fields a thread's cards changed: the only ones its Undo lines read. */
export function changedFields(messages: ThreadMessage[]): Map<string, ChangeableField[]> {
  const wanted = new Map<string, ChangeableField[]>();
  for (const m of messages) {
    if (m.card?.kind !== "canvas") continue;
    for (const i of m.card.instructions) {
      if (i.kind !== "set_field") continue;
      const fields = wanted.get(i.nodeId) ?? [];
      if (!fields.includes(i.field)) wanted.set(i.nodeId, [...fields, i.field]);
    }
  }
  return wanted;
}

async function run(i: CanvasInstruction, deps: ApplyDeps): Promise<InstructionResult> {
  const { store } = deps;
  switch (i.kind) {
    case "add_node": {
      const { addNode, updateNodeData } = store.getState();
      addNode(i.type, deps.position(i.near), i.id);
      if (i.title) updateNodeData(i.id, { title: i.title });
      // Pan to it (the old recipe's setCenter), then open its detail view.
      deps.reveal(i.id);
      store.getState().setFocusedNodeId(i.id);
      return OK;
    }
    case "create_script_node": {
      const { addNode, updateNodeData } = store.getState();
      addNode("script", deps.position(), i.id);
      updateNodeData(i.id, { source: i.source, title: i.title });
      deps.reveal(i.id);
      return OK;
    }
    case "parse_script":
      return parseScript(i.nodeId, deps);
    case "open_node": {
      if (!nodeById(store, i.nodeId)) return fail(NODE_GONE);
      deps.reveal(i.nodeId);
      store.getState().setFocusedNodeId(i.nodeId);
      return OK;
    }
    case "connect":
      return connect(i.from, i.to, deps);
    case "set_field": {
      const node = nodeById(store, i.nodeId);
      if (!node) return fail(NODE_GONE);
      if (fieldOf(node.type) !== i.field) return fail("That node has no such field.");
      const current = currentFieldValue(i, store);
      // Nothing changes: no write, no save, no mark (D528 marks only a changed value).
      if (current === i.after) return OK;
      // Typed by hand while the model ran: the person's text wins, since Undo could only put back
      // the older text the server read (spec §3). An unsaved draft in an open editor is local
      // state, not the store, so D520 still lets the copilot's change replace it.
      if (current !== i.before) return fail(CHANGED_WHILE_WORKING);
      return writeField(i.nodeId, i.field, i.after, deps);
    }
    case "add_reference":
      return addReference(i, deps);
    case "start_guided": {
      const refusal = deps.startGuided(i.slots);
      return refusal ? fail(refusal) : OK;
    }
    case "cancel_guided":
      deps.cancelGuided();
      return OK;
  }
}

// The one field path, for a change and its undo alike. A prompt is the same three steps as the
// prompt focus view's Save: the database first, then the store, then the cached versions.
async function writeField(nodeId: string, field: ChangeableField, value: string, deps: ApplyDeps): Promise<InstructionResult> {
  const { store } = deps;
  const node = nodeById(store, nodeId);
  if (!node) return fail(NODE_GONE);
  if (field === "shot.action") {
    store.getState().updateNodeData(nodeId, shotActionPatch(node.data as Record<string, unknown>, value));
  } else {
    await deps.savePromptOutput(nodeId, value);
    store.getState().updateNodeData(nodeId, { parsed: value });
    deps.setVersionOutput(nodeId, value);
  }
  const s = store.getState();
  s.markCopilotChange(nodeId);
  // D520 / D528 — an open node shows the change in its panel; any other is panned to.
  if (s.focusedNodeId !== nodeId && !s.openFocusViewIds.includes(nodeId)) deps.reveal(nodeId);
  return OK;
}

// The old copilot's parse recipe: POST the parse, store it under the current grouping rules in the
// same write (fanOutShots reads it synchronously), then fan the shots out.
async function parseScript(nodeId: string, deps: ApplyDeps): Promise<InstructionResult> {
  const { store, canvasId } = deps;
  const target = nodeById(store, nodeId);
  if (!target) return fail(NODE_GONE);
  const source = ((target.data as { source?: string }).source ?? "").trim();
  if (!source) return fail("That script node has no text to parse yet.");
  const result = await deps.parseScript(nodeId, source);
  if (!result.ok) return fail(result.error);
  if (!nodeById(store, nodeId)) return fail(NODE_GONE); // deleted while the parse ran
  const output = result.output;
  store.getState().updateNodeData(nodeId, { parsed: output, groupingVersion: CURRENT_GROUPING_VERSION });
  if ((output.visual_script?.shots?.length ?? 0) > 0) store.getState().fanOutShots(nodeId, canvasId);
  deps.reveal(nodeId);
  return OK;
}

// Rechecked against the canvas as it is now: the person may have wired something since the
// server read it. All or nothing, so the thread's one line for this instruction stays true.
function connect(from: string[], to: string, deps: ApplyDeps): InstructionResult {
  const state = deps.store.getState();
  const { nodes, edges } = state;
  const byId = (id: string) => nodes.find((n) => n.id === id) ?? null;
  const plan = planConnections(from, to, nodes, edges, (id) => isNodeGenerating(state, id), byId);
  if (!plan.target) return fail(NODE_GONE);
  if (plan.unknown.length) return fail(NODE_GONE);
  if (plan.rejected.length) return fail(plan.rejected[0].reason);
  plan.wired.forEach((w) => state.connectNodes(w.sourceId, plan.target!.id));
  return OK;
}

// The canvas's image paste, with the picture imported from its URL instead of uploaded: add the
// File node, save it at once so the file route finds it, import, then wire it in. Any failure
// takes the node away again.
async function addReference(i: Extract<CanvasInstruction, { kind: "add_reference" }>, deps: ApplyDeps): Promise<InstructionResult> {
  const { store } = deps;
  const target = nodeById(store, i.to);
  if (!target) return fail(NODE_GONE);
  const url = i.attachment.url;
  if (!url) return fail("That picture has no image to add.");
  // The hand-drawn checks, before anything is added (a prompt may have filled up since).
  const { nodes, edges } = store.getState();
  const refusal = connectionRefusal({ id: i.id, type: "file" }, target, nodes, edges);
  if (refusal) return fail(refusal);

  store.getState().addNode("file", deps.position(i.to), i.id);
  try {
    await deps.saveNodesNow();
    const data = await deps.importImage(i.id, url);
    if (!nodeById(store, i.to)) throw new Error(NODE_GONE); // deleted while the picture imported
    store.getState().updateNodeData(i.id, data);
    store.getState().connectNodes(i.id, i.to);
    return OK;
  } catch (e) {
    store.getState().deleteNode(i.id);
    throw e;
  }
}
