import { describe, expect, it } from "vitest";
import {
  canvasCardSchema, guidedNoteLine, instructionLine, instructionResultSchema, undoState,
  type CanvasCard, type CanvasInstruction, type GuidedNote,
} from "../instructions";
import { imageForShot } from "@/lib/copilot/playbooks";
import { threadCardSchema } from "@/lib/journey/thread/schema";
import { rowToThreadMessage } from "@/lib/journey/thread/rows";

const ID = "11111111-1111-4111-8111-111111111111";
const labels = { s3: "Shot 3", p1: "Shot 3 · Prompt", n2: "Script" };
const ok = { ok: true as const };

const cases: [CanvasInstruction, string, string][] = [
  [{ kind: "set_field", nodeId: "s3", field: "shot.action", before: "a", after: "b" }, "Changed Shot 3's action", "change Shot 3's action"],
  [{ kind: "set_field", nodeId: "p1", field: "prompt.text", before: "a", after: "b" }, "Changed Shot 3 · Prompt's prompt", "change Shot 3 · Prompt's prompt"],
  [{ kind: "add_node", id: ID, type: "prompt" }, "Added a Prompt", "add a Prompt node"],
  [{ kind: "create_script_node", id: ID, title: "Reel", source: "x" }, "Added the script “Reel”", "add the script “Reel”"],
  [{ kind: "parse_script", nodeId: "n2" }, "Split Script into shots", "split Script into shots"],
  [{ kind: "open_node", nodeId: "s3" }, "Opened Shot 3", "open Shot 3"],
  [{ kind: "connect", from: ["s3", "n2"], to: "p1" }, "Connected Shot 3, Script to Shot 3 · Prompt", "connect Shot 3, Script to Shot 3 · Prompt"],
  [{ kind: "add_reference", id: ID, attachment: { kind: "image", id: ID, name: "ref.png", url: null }, to: "s3" }, "Added ref.png as a reference for Shot 3", "add ref.png as a reference for Shot 3"],
  [{ kind: "start_guided", playbook: "image-for-shot", slots: {} }, "Started an image for a node", "start an image for a node"],
  [{ kind: "cancel_guided" }, "Stopped the image-for-shot run", "stop the image-for-shot run"],
];

describe("instructionLine", () => {
  it.each(cases)("%j done", (i, done, imperative) => {
    expect(instructionLine(i, ok, labels)).toEqual({ text: done, state: "done" });
    expect(instructionLine(i, { ok: false, reason: "Gone." }, labels)).toEqual({ text: `Couldn't ${imperative}: Gone.`, state: "failed" });
    expect(instructionLine(i, null, labels)).toEqual({ text: `Not confirmed on the canvas: ${imperative}`, state: "unconfirmed" });
  });
  it("names the shot of a guided start", () => {
    const i: CanvasInstruction = { kind: "start_guided", playbook: "image-for-shot", slots: { shot: "s3" } };
    expect(instructionLine(i, ok, labels).text).toBe("Started an image for Shot 3");
  });
});

describe("guidedNoteLine", () => {
  const note = (step: GuidedNote["step"], label: string, handles: string[] = ["SHOT-1A2B", "IMG-3C4D"]): GuidedNote =>
    ({ kind: "guided", step, playbook: "image-for-shot", label, handles });
  const instructionAfter = (label: string) => {
    const at = imageForShot.steps.findIndex((s) => s.label === label);
    const next = imageForShot.steps.slice(at + 1).find((s) => s.actor === "human");
    return next?.actor === "human" ? next.instruction : null;
  };

  it("an advance names the shot and the step, then the person's next step", () => {
    expect(guidedNoteLine(note("advanced", "Prompt generated"))).toBe(
      `Image for SHOT-1A2B: Prompt generated. Your turn: ${instructionAfter("Prompt generated")}`,
    );
  });

  it("takes the next instruction from the playbook: the first person's step after the one done", () => {
    const line = guidedNoteLine(note("advanced", "Open the prompt editor"));
    expect(line).toBe(`Image for SHOT-1A2B: Open the prompt editor. Your turn: ${instructionAfter("Open the prompt editor")}`);
    expect(instructionAfter("Open the prompt editor")).toMatch(/^Write the instruction in the prompt editor/);
    expect(instructionAfter("Prompt generated")).toMatch(/^Review the prompt and hit Generate/);
    expect(line).not.toMatch(/YOUR TURN/);
  });

  it("leaves out \"Your turn\" when no person's step follows", () => {
    expect(guidedNoteLine(note("advanced", "Image generated"))).toBe("Image for SHOT-1A2B: Image generated.");
  });

  it("says \"the shot\" when the note names no node", () => {
    expect(guidedNoteLine(note("done", "Image generated", []))).toBe("Image for the shot is done.");
  });

  it("words a finished, a cancelled and a stopped run", () => {
    expect(guidedNoteLine(note("done", "Image generated"))).toBe("Image for SHOT-1A2B is done.");
    expect(guidedNoteLine(note("cancelled", "Prompt generated"))).toBe("Stopped the image for SHOT-1A2B.");
    expect(guidedNoteLine(note("stopped", "Open the prompt editor"))).toBe(
      "The image for SHOT-1A2B stopped when the page closed, after “Open the prompt editor”.",
    );
  });
});

describe("undoState", () => {
  const set: CanvasInstruction = { kind: "set_field", nodeId: "s3", field: "shot.action", before: "a", after: "b" };
  const card = (over: Partial<CanvasCard> = {}): CanvasCard => ({
    kind: "canvas", instructions: [set, { kind: "cancel_guided" }], labels, results: [ok, ok], undone: [], ...over,
  });
  it("available", () => expect(undoState(card(), 0, "b")).toBe("available"));
  it("undone", () => expect(undoState(card({ undone: [0] }), 0, "b")).toBe("undone"));
  it("changed-since, including a node that is gone", () => {
    expect(undoState(card(), 0, "c")).toBe("changed-since");
    expect(undoState(card(), 0, null)).toBe("changed-since");
  });
  it("none for other kinds, unconfirmed or failed", () => {
    expect(undoState(card(), 1, "b")).toBe("none");
    expect(undoState(card({ results: null }), 0, "b")).toBe("none");
    expect(undoState(card({ results: [{ ok: false, reason: "x" }, ok] }), 0, "b")).toBe("none");
  });
});

describe("thread card", () => {
  const card = { kind: "canvas", instructions: [{ kind: "cancel_guided" }], labels: {}, results: null, undone: [] };
  it("accepts a canvas card and a guided note", () => {
    expect(canvasCardSchema.safeParse(card).success).toBe(true);
    expect(threadCardSchema.parse(card)).toEqual(card);
    const note = { kind: "guided", step: "done", playbook: "image-for-shot", label: "Image generated", handles: ["SHOT-08F1"] };
    expect(threadCardSchema.parse(note)).toEqual(note);
  });
  it("round-trips through rowToThreadMessage", () => {
    const m = rowToThreadMessage({ id: "1", role: "assistant", content: "", card, attachments: [], suggestions: [], created_at: "t" });
    expect(m.card).toEqual(card);
  });
});

describe("instructionResultSchema", () => {
  it("caps a failure reason at 300 characters", () => {
    expect(instructionResultSchema.safeParse({ ok: false, reason: "x".repeat(300) }).success).toBe(true);
    expect(instructionResultSchema.safeParse({ ok: false, reason: "x".repeat(301) }).success).toBe(false);
  });
});
