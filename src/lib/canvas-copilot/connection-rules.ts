import { canAcceptIncoming, canConnect } from "@/lib/canvas-nodes";
import { wouldCreateCycle } from "@/lib/canvas/graph";
import { editorConnectRefusal } from "@/lib/editor/rules";

export type AppNodeLike = { id: string; type?: string; data?: unknown };
type EdgeLike = { source: string; target: string };
type EndLike = { id: string; type?: string };

const MAX_FILES_PER_PROMPT = 5;

/** The rules a hand-drawn connection is held to, in order. One source of truth for the canvas's
 *  drag check and the copilot. Returns a short sentence, or null when the wire is allowed. */
export function handDrawnRefusal(
  source: EndLike,
  target: EndLike,
  nodes: readonly AppNodeLike[],
  edges: readonly EdgeLike[],
): string | null {
  if (!canConnect(source.type ?? "", target.type ?? "")) return "That connection isn't allowed.";
  const incoming = edges.filter((e) => e.target === target.id).length;
  if (!canAcceptIncoming(target.type ?? "", incoming)) return "That node takes one input.";
  const typeOf = (id: string) => nodes.find((n) => n.id === id)?.type;
  // script → prompt: one script can only wire to a single prompt
  if (source.type === "script" && target.type === "prompt") {
    if (edges.some((e) => e.source === source.id && typeOf(e.target) === "prompt")) {
      return "A script feeds one prompt.";
    }
  }
  // shot → prompt: only one shot input per prompt
  if (source.type === "shot" && target.type === "prompt") {
    if (edges.some((e) => e.target === target.id && typeOf(e.source) === "shot")) {
      return "A prompt takes one shot.";
    }
  }
  // file → prompt: max 5 file inputs per prompt node
  if (source.type === "file" && target.type === "prompt") {
    const files = edges.filter((e) => e.target === target.id && typeOf(e.source) === "file").length;
    if (files >= MAX_FILES_PER_PROMPT) return "A prompt takes at most 5 files.";
  }
  return null;
}

/** Every reason a wire can be refused: the hand-drawn rules, then a loop, then the Editor's. */
export function connectionRefusal(
  source: EndLike,
  target: EndLike,
  nodes: readonly AppNodeLike[],
  edges: readonly EdgeLike[],
  isGenerating: (nodeId: string) => boolean = () => false,
): string | null {
  const drawn = handDrawnRefusal(source, target, nodes, edges);
  if (drawn) return drawn;
  if (wouldCreateCycle(edges, source.id, target.id)) return "That connection would create a loop.";
  const full = nodes.find((n) => n.id === source.id);
  if (full) {
    return editorConnectRefusal({ type: full.type, data: full.data }, target.type, isGenerating(source.id));
  }
  return null;
}
