import { describe, expect, it } from "vitest";
import { ABILITIES, canvasTools, type AbilityDeps } from "../abilities";
import { nodeLabels } from "../context";
import type { CanvasInstruction } from "../instructions";
import { nodeHandle } from "@/lib/nodes/describe-node";
import { ONE_EDITOR_PER_CANVAS } from "@/lib/editor/rules";
import { CANVAS_OPEN_FIELD_MAX_CHARS } from "../constants";
import { EDITOR, FRESH_PROMPT, PICTURE, PROMPT, REVIEW, row, SCRIPT, SHOT, SHOT2, shotRow, snapOf } from "./fixtures";

const NEW_ID = "9a9a0000-0000-4000-8000-00000000000a";
const picture = { kind: "image" as const, id: PICTURE, name: "cup.png", url: "https://storage.googleapis.com/b/clients/c1/canvases/cv1/copilot/cup.png" };
const h = (id: string, type: string) => nodeHandle({ id, type });

function setup(over: Partial<AbilityDeps> = {}, nodes = [
  shotRow(SHOT, "She pours the chai", 1), shotRow(SHOT2, "Close on her smile", 2),
  row(PROMPT, "prompt", {}, "A steel tumbler, morning light"), row(FRESH_PROMPT, "prompt"),
  row(SCRIPT, "script", { source: "HOOK: chai" }),
], edges: [string, string][] = []) {
  const emitted: CanvasInstruction[] = [];
  const snap = snapOf(nodes, edges);
  const deps: AbilityDeps = {
    snap, labels: nodeLabels(snap), images: [picture], scriptFile: null, messageText: "",
    emit: (i) => emitted.push(i), newId: () => NEW_ID, ...over,
  };
  const tools = canvasTools(deps);
  const run = (name: string, args: unknown) => tools[name].run(tools[name].schema.parse(args));
  return { emitted, run, deps, tools };
}

describe("canvas abilities", () => {
  it("add_node emits one add_node with the server's id", async () => {
    const t = setup();
    const out = await t.run("add_node", { type: "image-gen", title: "Hero", near: h(PROMPT, "prompt") });
    expect(t.emitted).toEqual([{ kind: "add_node", id: NEW_ID, type: "image-gen", title: "Hero", near: PROMPT }]);
    expect(out).not.toMatch(/^Error/);
  });

  it("add_node refuses a second Editor and emits nothing", async () => {
    const t = setup({}, [row(EDITOR, "editor")]);
    expect(await t.run("add_node", { type: "editor" })).toBe(`Error: ${ONE_EDITOR_PER_CANVAS}`);
    expect(t.emitted).toEqual([]);
  });

  it("add_node for a second Client review opens the one there is", async () => {
    const t = setup({}, [row(REVIEW, "client-review")]);
    await t.run("add_node", { type: "client-review" });
    expect(t.emitted).toEqual([{ kind: "open_node", nodeId: REVIEW }]);
  });

  it("create_script_node takes the message's text, and offers to split it", async () => {
    const t = setup({ messageText: "HOOK: a cup of chai\nSTEP: pour" });
    const out = await t.run("create_script_node", { title: "Chai", from: "message" });
    expect(t.emitted).toEqual([{ kind: "create_script_node", id: NEW_ID, title: "Chai", source: "HOOK: a cup of chai\nSTEP: pour" }]);
    expect(out).toMatch(/shots/);
  });

  it("create_script_node from a file needs a file", async () => {
    const t = setup();
    expect(await t.run("create_script_node", { title: "Chai", from: "file" })).toMatch(/^Error: /);
    const withFile = setup({ scriptFile: { name: "chai.md", text: "HOOK: chai" } });
    await withFile.run("create_script_node", { title: "Chai", from: "file" });
    expect(withFile.emitted).toEqual([{ kind: "create_script_node", id: NEW_ID, title: "Chai", source: "HOOK: chai" }]);
  });

  it("parse_script emits one parse_script for the named script", async () => {
    const t = setup();
    await t.run("parse_script", { node: h(SCRIPT, "script") });
    expect(t.emitted).toEqual([{ kind: "parse_script", nodeId: SCRIPT }]);
  });

  it("open_node emits one open_node, by handle or id", async () => {
    const t = setup();
    await t.run("open_node", { node: `@${h(SHOT, "shot")}` });
    await t.run("open_node", { node: PROMPT });
    expect(t.emitted).toEqual([{ kind: "open_node", nodeId: SHOT }, { kind: "open_node", nodeId: PROMPT }]);
    expect(await t.run("open_node", { node: "SHOT-ZZZZ" })).toMatch(/^Error: /);
  });

  it("connect_nodes from two shots into one prompt emits one pair and names the refusal", async () => {
    const t = setup();
    const out = await t.run("connect_nodes", { from: [h(SHOT, "shot"), h(SHOT2, "shot")], to: h(FRESH_PROMPT, "prompt") });
    expect(t.emitted).toEqual([{ kind: "connect", from: [SHOT], to: FRESH_PROMPT }]);
    expect(out).toContain(h(SHOT2, "shot"));
    expect(out).toContain("A prompt takes one shot.");
  });

  it("set_shot_action emits one set_field with the saved action as before", async () => {
    const t = setup();
    await t.run("set_shot_action", { node: h(SHOT, "shot"), text: "She pours the chai slowly" });
    expect(t.emitted).toEqual([{ kind: "set_field", nodeId: SHOT, field: "shot.action", before: "She pours the chai", after: "She pours the chai slowly" }]);
  });

  it("set_shot_action with unchanged text emits nothing", async () => {
    const t = setup();
    expect(await t.run("set_shot_action", { node: SHOT, text: "She pours the chai" })).toBe("Already says that.");
    expect(t.emitted).toEqual([]);
  });

  it("set_prompt emits one set_field with the generated text as before", async () => {
    const t = setup();
    await t.run("set_prompt", { node: h(PROMPT, "prompt"), text: "A steel tumbler, golden hour" });
    expect(t.emitted).toEqual([{ kind: "set_field", nodeId: PROMPT, field: "prompt.text", before: "A steel tumbler, morning light", after: "A steel tumbler, golden hour" }]);
  });

  it("set_prompt on a prompt never generated emits nothing and asks for Generate first", async () => {
    const t = setup();
    expect(await t.run("set_prompt", { node: FRESH_PROMPT, text: "anything" }))
      .toBe("Error: this prompt has not been generated yet. Ask the person to press Generate first.");
    expect(t.emitted).toEqual([]);
  });

  it("set_prompt rewrites an open prompt longer than the in-play cut, and refuses it when not open", async () => {
    const long = "w".repeat(3000);
    const nodes = [row(PROMPT, "prompt", {}, long)];
    const open = setup({ openNodeId: PROMPT }, nodes);
    await open.run("set_prompt", { node: PROMPT, text: `${long} at dusk` });
    expect(open.emitted).toEqual([{ kind: "set_field", nodeId: PROMPT, field: "prompt.text", before: long, after: `${long} at dusk` }]);
    const closed = setup({}, nodes);
    expect(await closed.run("set_prompt", { node: PROMPT, text: "short" }))
      .toBe("Error: this prompt is too long for me to see whole here. Ask the person to open it and ask again.");
    expect(closed.emitted).toEqual([]);
  });

  it("set_prompt refuses an open prompt longer than the open cut", async () => {
    const t = setup({ openNodeId: PROMPT }, [row(PROMPT, "prompt", {}, "w".repeat(CANVAS_OPEN_FIELD_MAX_CHARS + 1))]);
    expect(await t.run("set_prompt", { node: PROMPT, text: "short" })).toBe("Error: this prompt is too long for me to rewrite safely.");
    expect(t.emitted).toEqual([]);
  });

  it("add_reference emits one add_reference for an attached picture", async () => {
    const t = setup();
    await t.run("add_reference", { picture: PICTURE, to: h(PROMPT, "prompt") });
    expect(t.emitted).toEqual([{ kind: "add_reference", id: NEW_ID, attachment: picture, to: PROMPT }]);
  });

  it("add_reference with an unknown picture id errors", async () => {
    const t = setup();
    expect(await t.run("add_reference", { picture: "0000aaaa-0000-4000-8000-000000000000", to: PROMPT })).toMatch(/^Error: /);
    expect(t.emitted).toEqual([]);
  });

  it("look_at_picture emits nothing and points the model at the picture", async () => {
    const t = setup();
    expect(await t.run("look_at_picture", { picture: PICTURE })).toBe("The picture is attached to this message; describe what you see.");
    expect(t.emitted).toEqual([]);
  });

  it("start_image_for_shot emits one start_guided in the runner's handle form, and labels the shot", async () => {
    const t = setup();
    await t.run("start_image_for_shot", { shot: SHOT, refs: "none" });
    expect(t.emitted).toEqual([{ kind: "start_guided", playbook: "image-for-shot", slots: { shot: h(SHOT, "shot"), refs: [] } }]);
    expect(t.deps.labels[h(SHOT, "shot")]).toBe(t.deps.labels[SHOT]);
  });

  it("cancel_guided_run emits one cancel_guided", async () => {
    const t = setup();
    await t.run("cancel_guided_run", {});
    expect(t.emitted).toEqual([{ kind: "cancel_guided" }]);
  });

  it("reply_choices is quiet and changes nothing", async () => {
    const offered: string[][] = [];
    const t = setup({ suggest: (c) => offered.push(c) });
    expect(t.tools.reply_choices.quiet).toBe(true);
    await t.run("reply_choices", { choices: ["Make it moodier"] });
    expect(offered).toEqual([["Make it moodier"]]);
    expect(t.emitted).toEqual([]);
  });

  it("a later call sees a node an earlier call added", async () => {
    const t = setup();
    await t.run("add_node", { type: "prompt" });
    await t.run("connect_nodes", { from: [SHOT], to: NEW_ID });
    expect(t.emitted.map((i) => i.kind)).toEqual(["add_node", "connect"]);
  });

  it("ABILITIES names every tool, and none is paid", () => {
    const t = setup();
    expect(ABILITIES.map((a) => a.name).sort()).toEqual(Object.keys(t.tools).sort());
    expect(ABILITIES.every((a) => a.paid === false)).toBe(true);
    // Every tool that can change the canvas shows a line while it runs.
    for (const a of ABILITIES) if (a.name !== "reply_choices") expect(t.tools[a.name].label).toBeTruthy();
  });
});
