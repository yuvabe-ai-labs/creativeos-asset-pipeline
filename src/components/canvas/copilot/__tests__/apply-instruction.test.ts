import { describe, it, expect, vi } from "vitest";
import type { Edge } from "@xyflow/react";
import { createCanvasStore, type CanvasStore } from "@/lib/canvas-store";
import type { AppNode } from "@/lib/canvas-nodes";
import type { CanvasInstruction } from "@/lib/canvas-copilot/instructions";
import { shotAction } from "@/lib/canvas-copilot/fields";
import { applyInstruction, changedFields, currentFieldValue, fieldValuesOf, undoInstruction, type ApplyDeps } from "../apply-instruction";

vi.mock("sonner", () => ({
  toast: Object.assign(vi.fn(), { success: vi.fn(), info: vi.fn(), error: vi.fn() }),
}));

const ADD_ID = "11111111-1111-4111-8111-111111111111";
const PIC_ID = "22222222-2222-4222-8222-222222222222";

const shot = (id: string, description: string): AppNode =>
  ({
    id, type: "shot", position: { x: 0, y: 0 },
    data: { script: { visual_script: { shots: [{ description, dialogue: "Hi" }, { description: "second row" }] } } },
  }) as unknown as AppNode;
const prompt = (id: string, parsed: unknown = "A sunlit kitchen"): AppNode =>
  ({ id, type: "prompt", position: { x: 400, y: 0 }, data: { title: "", parsed } }) as unknown as AppNode;

type Setup = { store: CanvasStore; deps: ApplyDeps; log: string[] };

function setup(nodes: AppNode[], edges: Edge[] = [], over: Partial<ApplyDeps> = {}): Setup {
  const store = createCanvasStore(nodes, edges);
  const log: string[] = [];
  const deps: ApplyDeps = {
    store,
    canvasId: "canvas-1",
    position: vi.fn(() => ({ x: 10, y: 20 })),
    reveal: vi.fn((id: string) => void log.push(`reveal:${id}`)),
    savePromptOutput: vi.fn(async (id: string, text: string) => void log.push(`save:${id}:${text}`)),
    setVersionOutput: vi.fn((id: string, text: string) => void log.push(`version:${id}:${text}`)),
    saveNodesNow: vi.fn(async () => {
      log.push(`saveNodes:${store.getState().nodes.map((n) => n.id).join(",")}`);
    }),
    importImage: vi.fn(async (id: string, url: string) => {
      log.push(`import:${id}:${url}`);
      return { fileUrl: "https://cdn/x.png", filename: "x.png", fileExt: "png", fileKind: "image" as const };
    }),
    parseScript: vi.fn(async () => ({ ok: true as const, output: { visual_script: { shots: [] } } as never })),
    startGuided: vi.fn(() => null),
    cancelGuided: vi.fn(),
    ...over,
  };
  return { store, deps, log };
}

const dataOf = (store: CanvasStore, id: string) =>
  store.getState().nodes.find((n) => n.id === id)?.data as Record<string, unknown>;

describe("applyInstruction: set_field", () => {
  it("changes a shot's action on its first row only and marks the node", async () => {
    const { store, deps } = setup([shot("s1", "She pours coffee")]);
    const i: CanvasInstruction = { kind: "set_field", nodeId: "s1", field: "shot.action", before: "She pours coffee", after: "She pours tea" };
    expect(await applyInstruction(i, deps)).toEqual({ ok: true });
    expect(shotAction(dataOf(store, "s1"))).toBe("She pours tea");
    const rows = (dataOf(store, "s1").script as { visual_script: { shots: { description: string; dialogue?: string }[] } }).visual_script.shots;
    expect(rows[0].dialogue).toBe("Hi");
    expect(rows[1].description).toBe("second row");
    expect(store.getState().copilotMarks.s1).toBe(1);
  });

  it("saves a prompt's text, then mirrors it into the store and the cached version", async () => {
    const { store, deps, log } = setup([prompt("p1")]);
    store.getState().setFocusedNodeId("p1");
    const i: CanvasInstruction = { kind: "set_field", nodeId: "p1", field: "prompt.text", before: "A sunlit kitchen", after: "A moody kitchen" };
    expect(await applyInstruction(i, deps)).toEqual({ ok: true });
    expect(log).toEqual(["save:p1:A moody kitchen", "version:p1:A moody kitchen"]);
    expect(dataOf(store, "p1").parsed).toBe("A moody kitchen");
    expect(store.getState().copilotMarks.p1).toBe(1);
    expect(deps.reveal).not.toHaveBeenCalled(); // it is the open node: its panel shows the change
  });

  it("pans to a changed node that is not open", async () => {
    const { deps } = setup([prompt("p1")]);
    await applyInstruction({ kind: "set_field", nodeId: "p1", field: "prompt.text", before: "A sunlit kitchen", after: "x" }, deps);
    expect(deps.reveal).toHaveBeenCalledWith("p1");
  });

  it("does not reveal a node whose focus view is on screen", async () => {
    const { store, deps } = setup([shot("s1", "a")]);
    store.getState().setFocusViewOpen("s1", true);
    await applyInstruction({ kind: "set_field", nodeId: "s1", field: "shot.action", before: "a", after: "b" }, deps);
    expect(deps.reveal).not.toHaveBeenCalled();
  });

  it("fails, writing nothing, when the prompt's save fails", async () => {
    const { store, deps } = setup([prompt("p1")], [], {
      savePromptOutput: vi.fn(async () => {
        throw new Error("Save failed");
      }),
    });
    const r = await applyInstruction({ kind: "set_field", nodeId: "p1", field: "prompt.text", before: "A sunlit kitchen", after: "x" }, deps);
    expect(r).toEqual({ ok: false, reason: "Save failed" });
    expect(dataOf(store, "p1").parsed).toBe("A sunlit kitchen");
    expect(deps.setVersionOutput).not.toHaveBeenCalled();
    expect(store.getState().copilotMarks.p1).toBeUndefined();
  });

  it("writes and marks nothing when the field already holds the new text", async () => {
    const { store, deps } = setup([shot("s1", "same")]);
    const before = store.getState().nodes;
    expect(await applyInstruction({ kind: "set_field", nodeId: "s1", field: "shot.action", before: "x", after: "same" }, deps)).toEqual({ ok: true });
    expect(store.getState().nodes).toBe(before);
    expect(store.getState().copilotMarks.s1).toBeUndefined();
  });

  it("refuses, writing nothing, a field edited by hand after the server read it", async () => {
    const { store, deps, log } = setup([shot("s1", "Typed while it ran"), prompt("p1")]);
    const nodes = store.getState().nodes;
    const shotChange: CanvasInstruction = { kind: "set_field", nodeId: "s1", field: "shot.action", before: "She pours coffee", after: "She pours tea" };
    const r = await applyInstruction(shotChange, deps);
    expect(r).toEqual({ ok: false, reason: "It changed while I was working; ask again." });
    expect(store.getState().nodes).toBe(nodes);
    expect(store.getState().copilotMarks.s1).toBeUndefined();
    const promptChange: CanvasInstruction = { kind: "set_field", nodeId: "p1", field: "prompt.text", before: "An older kitchen", after: "x" };
    expect((await applyInstruction(promptChange, deps)).ok).toBe(false);
    expect(log).toEqual([]);
    expect(dataOf(store, "p1").parsed).toBe("A sunlit kitchen");
    expect(deps.reveal).not.toHaveBeenCalled();
  });

  it("cuts a long error message to the schema's 300 characters", async () => {
    const { deps } = setup([prompt("p1")], [], {
      savePromptOutput: vi.fn(async () => {
        throw new Error("e".repeat(500));
      }),
    });
    const r = await applyInstruction({ kind: "set_field", nodeId: "p1", field: "prompt.text", before: "A sunlit kitchen", after: "x" }, deps);
    expect(r.ok === false && r.reason.length).toBe(300);
  });

  it("fails for a node that is gone", async () => {
    const { deps } = setup([]);
    expect(await applyInstruction({ kind: "set_field", nodeId: "gone", field: "shot.action", before: "a", after: "b" }, deps)).toEqual({
      ok: false,
      reason: "That node is no longer on the canvas.",
    });
  });
});

describe("applyInstruction: add_reference", () => {
  const ref = (to: string, url: string | null = "https://cdn/thumb.png"): CanvasInstruction => ({
    kind: "add_reference", id: PIC_ID, to,
    attachment: { kind: "image", id: "33333333-3333-4333-8333-333333333333", name: "cup.png", url },
  });

  it("adds the File node, saves it, imports the picture, then wires it in", async () => {
    const { store, deps, log } = setup([prompt("p1")]);
    // The store's actions are plain properties copied into each new state, so a spy set now
    // is still the one called after addNode replaces the state.
    const connect = vi.spyOn(store.getState(), "connectNodes");
    connect.mockImplementation((s, t) => void log.push(`connect:${s}->${t}`));
    expect(await applyInstruction(ref("p1"), deps)).toEqual({ ok: true });
    expect(log).toEqual([`saveNodes:p1,${PIC_ID}`, `import:${PIC_ID}:https://cdn/thumb.png`, `connect:${PIC_ID}->p1`]);
    expect(deps.position).toHaveBeenCalledWith("p1");
    expect(dataOf(store, PIC_ID)).toMatchObject({ fileUrl: "https://cdn/x.png", fileKind: "image" });
  });

  it("wires the picture into the node on the real store", async () => {
    const { store, deps } = setup([prompt("p1")]);
    await applyInstruction(ref("p1"), deps);
    expect(store.getState().edges.some((e) => e.source === PIC_ID && e.target === "p1")).toBe(true);
  });

  it("deletes the File node and fails when the import fails", async () => {
    const { store, deps } = setup([prompt("p1")], [], {
      importImage: vi.fn(async () => {
        throw new Error("Failed to import image from URL");
      }),
    });
    expect(await applyInstruction(ref("p1"), deps)).toEqual({ ok: false, reason: "Failed to import image from URL" });
    expect(store.getState().nodes.map((n) => n.id)).toEqual(["p1"]);
    expect(store.getState().removedNodeIds).toContain(PIC_ID);
  });

  it("fails, adding nothing, when the node it is for is gone", async () => {
    const { store, deps } = setup([]);
    expect(await applyInstruction(ref("gone"), deps)).toEqual({ ok: false, reason: "That node is no longer on the canvas." });
    expect(store.getState().nodes).toEqual([]);
  });
});

describe("applyInstruction: connect", () => {
  it("wires each source into the target", async () => {
    const { store, deps } = setup([shot("s1", "a"), prompt("p1")]);
    expect(await applyInstruction({ kind: "connect", from: ["s1"], to: "p1" }, deps)).toEqual({ ok: true });
    expect(store.getState().edges.map((e) => [e.source, e.target])).toEqual([["s1", "p1"]]);
  });

  it("refuses a prompt that gained a shot since the server read the canvas", async () => {
    const { store, deps } = setup([shot("s1", "a"), shot("s2", "b"), prompt("p1")]);
    store.getState().connectNodes("s2", "p1"); // the person wired a shot in meanwhile
    const r = await applyInstruction({ kind: "connect", from: ["s1"], to: "p1" }, deps);
    expect(r).toEqual({ ok: false, reason: "A prompt takes one shot." });
    expect(store.getState().edges.map((e) => e.source)).toEqual(["s2"]);
  });

  it("fails when the target is gone", async () => {
    const { deps } = setup([shot("s1", "a")]);
    expect(await applyInstruction({ kind: "connect", from: ["s1"], to: "gone" }, deps)).toEqual({
      ok: false,
      reason: "That node is no longer on the canvas.",
    });
  });
});

describe("applyInstruction: nodes and runs", () => {
  it("opens a node: reveals it, then opens its panel", async () => {
    const { store, deps } = setup([prompt("p1")]);
    expect(await applyInstruction({ kind: "open_node", nodeId: "p1" }, deps)).toEqual({ ok: true });
    expect(deps.reveal).toHaveBeenCalledWith("p1");
    expect(store.getState().focusedNodeId).toBe("p1");
  });

  it("fails to open a deleted node", async () => {
    const { store, deps } = setup([prompt("p1")]);
    store.getState().deleteNode("p1");
    expect(await applyInstruction({ kind: "open_node", nodeId: "p1" }, deps)).toEqual({
      ok: false,
      reason: "That node is no longer on the canvas.",
    });
    expect(store.getState().focusedNodeId).toBeNull();
  });

  it("adds a node near another, names it and opens it", async () => {
    const { store, deps } = setup([prompt("p1")]);
    expect(await applyInstruction({ kind: "add_node", id: ADD_ID, type: "image-gen", title: "Hero", near: "p1" }, deps)).toEqual({ ok: true });
    expect(deps.position).toHaveBeenCalledWith("p1");
    const added = store.getState().nodes.find((n) => n.id === ADD_ID)!;
    expect(added.type).toBe("image-gen");
    expect(added.position).toEqual({ x: 10, y: 20 });
    expect((added.data as { title?: string }).title).toBe("Hero");
    expect(store.getState().focusedNodeId).toBe(ADD_ID);
  });

  it("makes a script node with its text and title, and shows it", async () => {
    const { store, deps } = setup([]);
    expect(await applyInstruction({ kind: "create_script_node", id: ADD_ID, title: "Launch", source: "HOOK: ..." }, deps)).toEqual({ ok: true });
    expect(dataOf(store, ADD_ID)).toMatchObject({ source: "HOOK: ...", title: "Launch" });
    expect(deps.reveal).toHaveBeenCalledWith(ADD_ID);
  });

  it("parses a script, stores the result and fans out its shots", async () => {
    const script = { id: "sc", type: "script", position: { x: 0, y: 0 }, data: { title: "", source: "HOOK" } } as unknown as AppNode;
    const output = { visual_script: { shots: [{ description: "one" }] } };
    const { store, deps } = setup([script], [], { parseScript: vi.fn(async () => ({ ok: true as const, output: output as never })) });
    const fan = vi.spyOn(store.getState(), "fanOutShots").mockImplementation(() => {});
    expect(await applyInstruction({ kind: "parse_script", nodeId: "sc" }, deps)).toEqual({ ok: true });
    expect(deps.parseScript).toHaveBeenCalledWith("sc", "HOOK");
    expect(dataOf(store, "sc").parsed).toBe(output);
    expect(fan).toHaveBeenCalledWith("sc", "canvas-1");
  });

  it("reports a failed parse in its own words", async () => {
    const script = { id: "sc", type: "script", position: { x: 0, y: 0 }, data: { title: "", source: "HOOK" } } as unknown as AppNode;
    const { deps } = setup([script], [], {
      parseScript: vi.fn(async () => ({ ok: false as const, reason: "failed" as const, error: "Parsing failed." })),
    });
    expect(await applyInstruction({ kind: "parse_script", nodeId: "sc" }, deps)).toEqual({ ok: false, reason: "Parsing failed." });
  });

  it("starts a guided run, passing on the runner's refusal", async () => {
    const { deps } = setup([], [], { startGuided: vi.fn(() => "A run is already going.") });
    const r = await applyInstruction({ kind: "start_guided", playbook: "image-for-shot", slots: { shot: "SHOT-1A2B", refs: [] } }, deps);
    expect(deps.startGuided).toHaveBeenCalledWith({ shot: "SHOT-1A2B", refs: [] });
    expect(r).toEqual({ ok: false, reason: "A run is already going." });
  });

  it("cancels the guided run", async () => {
    const { deps } = setup([]);
    expect(await applyInstruction({ kind: "cancel_guided" }, deps)).toEqual({ ok: true });
    expect(deps.cancelGuided).toHaveBeenCalled();
  });
});

describe("undoInstruction", () => {
  const change: Extract<CanvasInstruction, { kind: "set_field" }> = {
    kind: "set_field", nodeId: "s1", field: "shot.action", before: "She pours coffee", after: "She pours tea",
  };

  it("restores what the field held when nothing has changed it since", async () => {
    const { store, deps } = setup([shot("s1", "She pours coffee")]);
    await applyInstruction(change, deps);
    expect(await undoInstruction(change, deps)).toEqual({ ok: true });
    expect(shotAction(dataOf(store, "s1"))).toBe("She pours coffee");
  });

  it("refuses, leaving the field alone, after a hand edit", async () => {
    const { store, deps } = setup([shot("s1", "She pours coffee")]);
    await applyInstruction(change, deps);
    store.getState().updateNodeData("s1", { script: { visual_script: { shots: [{ description: "Typed by hand" }] } } });
    expect(await undoInstruction(change, deps)).toEqual({ ok: false, reason: "It has changed since." });
    expect(shotAction(dataOf(store, "s1"))).toBe("Typed by hand");
  });

  it("restores a prompt through the same save path", async () => {
    const p: Extract<CanvasInstruction, { kind: "set_field" }> = {
      kind: "set_field", nodeId: "p1", field: "prompt.text", before: "A sunlit kitchen", after: "A moody kitchen",
    };
    const { store, deps, log } = setup([prompt("p1")]);
    await applyInstruction(p, deps);
    log.length = 0;
    expect(await undoInstruction(p, deps)).toEqual({ ok: true });
    expect(log).toContain("save:p1:A sunlit kitchen");
    expect(log).toContain("version:p1:A sunlit kitchen");
    expect(dataOf(store, "p1").parsed).toBe("A sunlit kitchen");
  });
});

describe("currentFieldValue", () => {
  it("reads a shot's action and a prompt's text, and null for a gone node or a non-text prompt", () => {
    const store = createCanvasStore([shot("s1", "a"), prompt("p1"), prompt("p2", { not: "text" })]);
    expect(currentFieldValue({ kind: "set_field", nodeId: "s1", field: "shot.action", before: "", after: "" }, store)).toBe("a");
    expect(currentFieldValue({ kind: "set_field", nodeId: "p1", field: "prompt.text", before: "", after: "" }, store)).toBe("A sunlit kitchen");
    expect(currentFieldValue({ kind: "set_field", nodeId: "p2", field: "prompt.text", before: "", after: "" }, store)).toBeNull();
    expect(currentFieldValue({ kind: "set_field", nodeId: "gone", field: "shot.action", before: "", after: "" }, store)).toBeNull();
  });
});

describe("the fields a thread's Undo lines read", () => {
  const card = (instructions: CanvasInstruction[]) => ({
    id: "m", role: "assistant" as const, content: "", attachments: [], suggestions: [], createdAt: "",
    card: { kind: "canvas" as const, instructions, labels: {}, results: null, undone: [] },
  });
  const set = (nodeId: string, field: "shot.action" | "prompt.text"): CanvasInstruction => ({ kind: "set_field", nodeId, field, before: "", after: "" });

  it("are the set_field changes on canvas cards, each once", () => {
    const wanted = changedFields([
      card([set("s1", "shot.action"), { kind: "open_node", nodeId: "p1" }]),
      card([set("s1", "shot.action"), set("p1", "prompt.text")]),
      { id: "u", role: "user", content: "hi", attachments: [], suggestions: [], createdAt: "", card: null },
    ]);
    expect([...wanted]).toEqual([["s1", ["shot.action"]], ["p1", ["prompt.text"]]]);
  });

  it("read what each field holds now, null for a gone node, and nothing when none is wanted", () => {
    const nodes = [shot("s1", "a"), prompt("p1"), prompt("p3")];
    const wanted = new Map([["s1", ["shot.action" as const]], ["p1", ["prompt.text" as const]], ["gone", ["shot.action" as const]]]);
    expect(fieldValuesOf(nodes, wanted)).toEqual({ "s1:shot.action": "a", "p1:prompt.text": "A sunlit kitchen", "gone:shot.action": null });
    expect(fieldValuesOf(nodes, new Map())).toEqual({});
  });

  it("read the same strings after a drag, so a shallow compare sees no change", () => {
    const nodes = [shot("s1", "a")];
    const wanted = new Map([["s1", ["shot.action" as const]]]);
    const moved = nodes.map((n) => ({ ...n, position: { x: 50, y: 50 } }));
    expect(fieldValuesOf(moved, wanted)).toEqual(fieldValuesOf(nodes, wanted));
  });
});
