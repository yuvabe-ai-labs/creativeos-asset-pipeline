import type { XYPosition } from "@xyflow/react";
import type { AppNode } from "@/lib/canvas-nodes";
import { nodeHandle } from "@/lib/nodes/describe-node";
import { connectionRefusal } from "./connection-rules";

// Which node the copilot means, and where a node it adds lands. Pure: shared by the canvas
// copilot's abilities on the server and the guided run in the browser.

// Where a copilot-created node lands: just right of the rightmost node (same row),
// or a sensible spot on an empty canvas. Pure + deterministic — the caller can pan
// to this exact point without waiting for React Flow to re-measure the new node.
export function placeNewNode(nodes: AppNode[]): XYPosition {
  if (nodes.length === 0) return { x: 240, y: 200 };
  const rightmost = nodes.reduce((a, b) => (b.position.x > a.position.x ? b : a));
  return { x: rightmost.position.x + 360, y: rightmost.position.y };
}

// Pick the Script node a parse_script action targets: the one whose handle the model named,
// else the most-recently-added Script node on the canvas, else null.
export function resolveScriptTarget(nodes: AppNode[], handle?: string): AppNode | null {
  const scripts = nodes.filter((n) => n.type === "script");
  if (handle) {
    const want = handle.trim().toUpperCase();
    const byHandle = scripts.find(
      (n) => nodeHandle({ id: n.id, type: n.type }).toUpperCase() === want,
    );
    if (byHandle) return byHandle;
  }
  return scripts.length > 0 ? scripts[scripts.length - 1] : null;
}

// Resolve any node the copilot named by handle (e.g. SHOT-1A2B) → the node, else null. Unlike
// resolveScriptTarget there is no "most recent" fallback — opening a node needs an explicit target.
export function resolveNodeTarget(nodes: AppNode[], handle: string): AppNode | null {
  const want = handle.trim().toUpperCase();
  return nodes.find((n) => nodeHandle({ id: n.id, type: n.type }).toUpperCase() === want) ?? null;
}

export type ConnectPlan = {
  target: AppNode | null;
  wired: { handle: string; sourceId: string }[];
  /** reason: why the wire is refused, in the words of the hand-drawn connection check. */
  rejected: { handle: string; reason: string }[];
  unknown: string[];
};

// Pure planner for connect_nodes: resolve the target + each source handle, then partition the
// sources into wired (allowed), rejected (resolvable but refused by the same check a hand-drawn
// connection gets, connectionRefusal) and unknown (handle resolved to nothing). A source wired
// earlier in the same batch counts as an edge, so two shots into one prompt wire only the first.
// `resolve` turns each reference into a node: by handle unless the caller resolves ids too.
export function planConnections(
  fromHandles: string[],
  toHandle: string,
  nodes: AppNode[],
  edges: readonly { source: string; target: string }[] = [],
  isGenerating: (nodeId: string) => boolean = () => false,
  resolve: (ref: string) => AppNode | null = (ref) => resolveNodeTarget(nodes, ref),
): ConnectPlan {
  const target = resolve(toHandle);
  const plan: ConnectPlan = { target, wired: [], rejected: [], unknown: [] };
  if (!target) return plan;
  for (const handle of fromHandles) {
    const source = resolve(handle);
    if (!source) {
      plan.unknown.push(handle);
      continue;
    }
    const sofar = [...edges, ...plan.wired.map((w) => ({ source: w.sourceId, target: target.id }))];
    const reason = connectionRefusal(source, target, nodes, sofar, isGenerating);
    if (reason) plan.rejected.push({ handle, reason });
    else plan.wired.push({ handle, sourceId: source.id });
  }
  return plan;
}
