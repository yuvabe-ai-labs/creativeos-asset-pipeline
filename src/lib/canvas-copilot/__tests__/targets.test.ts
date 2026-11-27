import { describe, it, expect } from "vitest";
import { placeNewNode, planConnections, resolveNodeTarget, resolveScriptTarget } from "../targets";
import { nodeHandle } from "@/lib/nodes/describe-node";
import type { AppNode } from "@/lib/canvas-nodes";

let seq = 0;
const nodeAt = (x: number, y: number): AppNode =>
  ({ id: `n${seq++}`, type: "text", position: { x, y }, data: {} }) as AppNode;

describe("placeNewNode", () => {
  it("drops the first node at a fixed spot on an empty canvas", () => {
    expect(placeNewNode([])).toEqual({ x: 240, y: 200 });
  });

  it("places the new node just right of a single node, on the same row", () => {
    expect(placeNewNode([nodeAt(100, 50)])).toEqual({ x: 460, y: 50 });
  });

  it("places to the right of the RIGHTMOST node, inheriting its row", () => {
    const nodes = [nodeAt(100, 50), nodeAt(800, 300), nodeAt(400, 900)];
    expect(placeNewNode(nodes)).toEqual({ x: 1160, y: 300 });
  });
});

describe("resolveScriptTarget", () => {
  const scriptNode = (id: string): AppNode =>
    ({ id, type: "script", position: { x: 0, y: 0 }, data: {} }) as AppNode;
  const textNode = (id: string): AppNode =>
    ({ id, type: "text", position: { x: 0, y: 0 }, data: {} }) as AppNode;

  it("returns null when there is no Script node", () => {
    expect(resolveScriptTarget([textNode("t1")])).toBeNull();
  });

  it("returns the most-recently-added Script node when no handle is given", () => {
    const nodes = [scriptNode("s1"), textNode("t1"), scriptNode("s2")];
    expect(resolveScriptTarget(nodes)?.id).toBe("s2");
  });

  it("returns the Script node whose handle the model named", () => {
    const nodes = [
      scriptNode("aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa"),
      scriptNode("bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb"),
    ];
    const h = nodeHandle({ id: nodes[0].id, type: "script" });
    expect(resolveScriptTarget(nodes, h)?.id).toBe(nodes[0].id);
  });
});

describe("resolveNodeTarget", () => {
  const node = (id: string, type: string): AppNode =>
    ({ id, type, position: { x: 0, y: 0 }, data: {} }) as AppNode;

  it("resolves ANY node type by its handle (case-insensitive)", () => {
    const nodes = [
      node("aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa", "shot"),
      node("bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb", "prompt"),
    ];
    const h = nodeHandle({ id: nodes[0].id, type: "shot" });
    expect(resolveNodeTarget(nodes, h.toLowerCase())?.id).toBe(nodes[0].id);
  });

  it("returns null when no node matches the handle (no 'most recent' fallback)", () => {
    expect(resolveNodeTarget([node("n1", "shot")], "SHOT-XXXX")).toBeNull();
  });
});

const n = (id: string, type: string) => ({ id, type, position: { x: 0, y: 0 }, data: {} }) as never;

describe("planConnections", () => {
  const file = n("aaaa1111", "file");   // FILE-AAAA
  const draw = n("bbbb2222", "draw");   // DRAW-BBBB
  const prompt = n("cccc3333", "prompt"); // PRM-CCCC
  const nodes = [file, draw, prompt];

  it("returns target:null when the target handle is unknown", () => {
    const plan = planConnections(["FILE-AAAA"], "PRM-ZZZZ", nodes);
    expect(plan.target).toBeNull();
  });
  it("wires valid sources, rejects invalid pairs, flags unknown handles", () => {
    const plan = planConnections(["FILE-AAAA", "DRAW-BBBB", "SHOT-ZZZZ"], "PRM-CCCC", nodes);
    expect(plan.target?.id).toBe("cccc3333");
    expect(plan.wired.map((w) => w.handle)).toEqual(["FILE-AAAA", "DRAW-BBBB"]);
    expect(plan.rejected).toEqual([]);
    expect(plan.unknown).toEqual(["SHOT-ZZZZ"]);
  });
  it("rejects a source that cannot connect to the target type, with the hand-drawn reason", () => {
    // prompt → file is not in VALID_CONNECTIONS
    const plan = planConnections(["PRM-CCCC"], "FILE-AAAA", nodes);
    expect(plan.wired).toEqual([]);
    expect(plan.rejected).toEqual([{ handle: "PRM-CCCC", reason: "That connection isn't allowed." }]);
  });
  // D390 — the Editor refuses a clip mid-generation, and says why.
  it("rejects a generating clip with the Editor's reason", () => {
    const vg = { id: "dddd4444", type: "video-gen", position: { x: 0, y: 0 }, data: { parsed: "https://s/a.mp4" } } as never;
    const ed = n("eeee5555", "editor");
    const plan = planConnections(["VID-DDDD"], "EDT-EEEE", [vg, ed], [], (id) => id === "dddd4444");
    expect(plan.wired).toEqual([]);
    expect(plan.rejected).toEqual([{ handle: "VID-DDDD", reason: "This clip is still generating. Connect it to the Editor once it finishes." }]);
    expect(planConnections(["VID-DDDD"], "EDT-EEEE", [vg, ed], [], () => false).wired).toHaveLength(1);
  });
  // The full hand-drawn check (connectionRefusal), counting wires made earlier in the same batch.
  it("wires only the first of two shots into one prompt, and says why the second is refused", () => {
    const shots = [n("1111aaaa", "shot"), n("2222bbbb", "shot")];
    const plan = planConnections(["SHOT-1111", "SHOT-2222"], "PRM-CCCC", [...shots, prompt]);
    expect(plan.wired.map((w) => w.sourceId)).toEqual(["1111aaaa"]);
    expect(plan.rejected).toEqual([{ handle: "SHOT-2222", reason: "A prompt takes one shot." }]);
  });
  it("refuses a wire that would make a loop", () => {
    // prompt → image-gen is drawn; image-gen → prompt is allowed by type but closes the loop.
    const p = n("aaaa0000", "prompt");
    const img = n("bbbb0000", "image-gen");
    const plan = planConnections(["IMG-BBBB"], "PRM-AAAA", [p, img], [{ source: "aaaa0000", target: "bbbb0000" }]);
    expect(plan.wired).toEqual([]);
    expect(plan.rejected).toEqual([{ handle: "IMG-BBBB", reason: "That connection would create a loop." }]);
  });
});
