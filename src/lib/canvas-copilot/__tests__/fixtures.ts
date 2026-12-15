import type { NodeWithActive } from "@/lib/canvas-nodes";
import type { CanvasSnapshot } from "../context";

/** A saved node row as `listNodes` returns it. `output` is the active version's output. */
export function row(id: string, type: string, data: Record<string, unknown> = {}, output?: unknown): NodeWithActive {
  return {
    id, canvas_id: "cv1", type, position: { x: 0, y: 0 }, data,
    active_version_id: output === undefined ? null : `v-${id}`,
    created_at: "", updated_at: "",
    active: output === undefined ? null : { output },
  };
}

/** A shot node row whose action is `action`. */
export const shotRow = (id: string, action: string, order?: number) =>
  row(id, "shot", { ...(order ? { order } : {}), script: { visual_script: { shots: [{ description: action }] } } });

export function snapOf(nodes: NodeWithActive[], edges: [string, string][] = []): CanvasSnapshot {
  return { nodes, edges: edges.map(([source, target], i) => ({ id: `e${i}`, source, target })) };
}

export const SHOT = "1a2b0000-0000-4000-8000-000000000001";
export const SHOT2 = "2b3c0000-0000-4000-8000-000000000002";
export const PROMPT = "3c4d0000-0000-4000-8000-000000000003";
export const FRESH_PROMPT = "4d5e0000-0000-4000-8000-000000000004";
export const SCRIPT = "5e6f0000-0000-4000-8000-000000000005";
export const EDITOR = "6f700000-0000-4000-8000-000000000006";
export const REVIEW = "70810000-0000-4000-8000-000000000007";
export const PICTURE = "81920000-0000-4000-8000-000000000008";
export const MULTISHOT = "92a30000-0000-4000-8000-000000000009";
