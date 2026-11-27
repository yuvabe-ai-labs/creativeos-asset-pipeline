import { z } from "zod";
import type { AgentTool } from "@/lib/journey/agent";
import { replyChoicesTool } from "@/lib/journey/reply-choices";
import type { Attachment } from "@/lib/journey/thread/attachment";
import type { AppNode, NodeWithActive } from "@/lib/canvas-nodes";
import { ADD_NODE_OPTIONS } from "@/lib/canvas-node-options";
import { soleClientReviewId } from "@/lib/client-review/rules";
import { addNodeRefusal } from "@/lib/editor/rules";
import { nodeHandle } from "@/lib/nodes/describe-node";
import { ADDABLE_NODE_TYPES, CANVAS_OPEN_FIELD_MAX_CHARS, CANVAS_SCRIPT_FILE_MAX_CHARS } from "./constants";
import { connectionRefusal } from "./connection-rules";
import { cardName, flowNode, visibleFieldChars, type CanvasSnapshot } from "./context";
import { fieldOf, promptText, shotAction, shotActionPatch } from "./fields";
import type { CanvasInstruction } from "./instructions";
import { planConnections, resolveNodeTarget, resolveScriptTarget } from "./targets";

// The one place a canvas copilot ability is declared (spec §8.1): what it reads, what it changes on
// the canvas, whether it costs money, and its tool. A tool never writes anything: it checks the call
// against the saved canvas and, only when it is allowed, emits an instruction for the editor to carry
// out (spec §8.2, §11). The loop, the panel and the thread do not change when one is added.

export type AbilityDeps = {
  /** The saved canvas this turn read. */
  snap: CanvasSnapshot;
  /** Node id → plain name. A tool adds the nodes it creates, and the shot a guided run names by
   *  handle, so the caller's card can name them. */
  labels: Record<string, string>;
  /** The pictures attached to this message. */
  images: Attachment[];
  scriptFile: { name: string; text: string } | null;
  messageText: string;
  /** The node open beside the copilot: its field is shown longer (visibleFieldChars). */
  openNodeId?: string | null;
  emit: (i: CanvasInstruction) => void;
  newId: () => string;
  /** Receives the reply buttons the model offers. */
  suggest?: (choices: string[]) => void;
};

export type Ability = {
  name: string; reads: string; changes: CanvasInstruction["kind"][]; paid: false;
  tool: (deps: AbilityDeps) => AgentTool;
};

/** Why a field the model could not see whole is not rewritten, or null when it saw all of it. */
function unseen(d: AbilityDeps, nodeId: string, before: string): string | null {
  if (before.length <= visibleFieldChars(nodeId, d.openNodeId)) return null;
  return nodeId === d.openNodeId
    ? "this prompt is too long for me to rewrite safely."
    : "this prompt is too long for me to see whole here. Ask the person to open it and ask again.";
}
const NOT_GENERATED = "this prompt has not been generated yet. Ask the person to press Generate first.";
const ALREADY = "Already says that.";
const fail = (reason: string) => `Error: ${reason}`;
const typeLabel = (type: string) => ADD_NODE_OPTIONS.find((o) => o.type === type)?.label ?? type;
const isAddable = (type: string): type is (typeof ADDABLE_NODE_TYPES)[number] => (ADDABLE_NODE_TYPES as readonly string[]).includes(type);

// The canvas as this turn has changed it so far: a later call sees a node or wire an earlier one
// asked for. Reads are made when a tool runs, never when it is built.
const nodesOf = (d: AbilityDeps): AppNode[] => d.snap.nodes.map(flowNode);
const rowOf = (d: AbilityDeps, id: string) => d.snap.nodes.find((n) => n.id === id) ?? null;

/** The node the model named, by id or by handle, with or without its "@". */
function find(d: AbilityDeps, ref: string): AppNode | null {
  const want = ref.trim().replace(/^@/, "");
  const nodes = nodesOf(d);
  return nodes.find((n) => n.id === want) ?? resolveNodeTarget(nodes, want);
}
const handleFor = (d: AbilityDeps, ref: string) => {
  const node = find(d, ref);
  return node ? nodeHandle(node) : ref.trim().replace(/^@/, "");
};
const called = (n: AppNode) => `${cardName(n)} (${nodeHandle(n)})`;
const nowhere = (ref: string) => fail(`there is no node called ${ref} on this canvas.`);

/** A node this turn added, as the rest of the turn sees it. */
function remember(d: AbilityDeps, id: string, type: string, data: Record<string, unknown>) {
  const added: NodeWithActive = {
    id, canvas_id: "", type, position: { x: 0, y: 0 }, data, active_version_id: null, created_at: "", updated_at: "", active: null,
  };
  d.snap.nodes.push(added);
  d.labels[id] = cardName(flowNode(added));
  return flowNode(added);
}

/** A field changed earlier in the turn reads as changed, so a second change has the right `before`. */
function replaceRow(d: AbilityDeps, id: string, next: (row: NodeWithActive) => NodeWithActive) {
  d.snap.nodes = d.snap.nodes.map((n) => (n.id === id ? next(n) : n));
}

const nodeArg = z.string().min(1).max(200);
const fieldText = z.string().trim().min(1).max(CANVAS_OPEN_FIELD_MAX_CHARS);

export const ABILITIES: readonly Ability[] = [
  {
    name: "add_node", reads: "the canvas", changes: ["add_node", "open_node"], paid: false,
    tool: (d) => ({
      description: "Add one empty node to the canvas and open it. The canvas has one Editor and one Client review node at most.",
      label: "Adding a node…",
      schema: z.object({
        type: z.enum([...ADDABLE_NODE_TYPES, "editor", "client-review"]),
        title: z.string().trim().min(1).max(120).optional(),
        near: nodeArg.optional().describe("A node to place it beside, by handle."),
      }),
      run: async (args) => {
        const { type, title, near } = args as { type: string; title?: string; near?: string };
        const nodes = nodesOf(d);
        // D495 — the canvas's one Client review node opens instead of a second one.
        const review = type === "client-review" ? soleClientReviewId(nodes) : null;
        if (review) {
          d.emit({ kind: "open_node", nodeId: review });
          return `The canvas already has a Client review node, so it is opened instead: ${called(nodes.find((n) => n.id === review)!)}.`;
        }
        const refusal = addNodeRefusal(type, nodes);
        if (refusal) return fail(refusal);
        if (!isAddable(type)) return fail(`a ${typeLabel(type)} node is added from the canvas's add menu, not from the chat.`);
        const beside = near ? find(d, near) : null;
        const id = d.newId();
        d.emit({ kind: "add_node", id, type, ...(title ? { title } : {}), ...(beside ? { near: beside.id } : {}) });
        const added = remember(d, id, type, title ? { title } : {});
        return `Added a ${typeLabel(type)} node, ${called(added)}, and opened it.`;
      },
    }),
  },
  {
    name: "create_script_node", reads: "the person's message or the script file attached to it", changes: ["create_script_node"], paid: false,
    tool: (d) => ({
      description: "Make a Script node from a reel script: the text of this message (from: message) or the .md/.txt file attached to it (from: file). Only when the message or the file really is a script.",
      label: "Adding the script…",
      schema: z.object({ title: z.string().trim().min(1).max(120), from: z.enum(["message", "file"]) }),
      run: async (args) => {
        const { title, from } = args as { title: string; from: "message" | "file" };
        if (from === "file" && !d.scriptFile) return fail("no script file is attached to this message.");
        const source = (from === "file" ? d.scriptFile!.text : d.messageText).trim().slice(0, CANVAS_SCRIPT_FILE_MAX_CHARS);
        if (!source) return fail("there is no script text to make a node from.");
        const id = d.newId();
        d.emit({ kind: "create_script_node", id, title, source });
        const added = remember(d, id, "script", { title, source });
        return `Added the Script node ${called(added)}. Offer to split it into shots (parse_script with node ${nodeHandle(added)}).`;
      },
    }),
  },
  {
    name: "parse_script", reads: "the Script node's text", changes: ["parse_script"], paid: false,
    tool: (d) => ({
      description: "Split a Script node into Shot nodes wired from it, as the Script node's own Parse does. Leave node out to use the newest Script node.",
      label: "Splitting the script into shots…",
      schema: z.object({ node: nodeArg.optional() }),
      run: async (args) => {
        const { node } = args as { node?: string };
        const named = node ? find(d, node) : null;
        if (node && !named) return nowhere(node);
        if (named && named.type !== "script") return fail(`${called(named)} is not a Script node.`);
        const target = resolveScriptTarget(nodesOf(d), named ? nodeHandle(named) : undefined);
        if (!target) return fail("there is no Script node on this canvas.");
        const source = (target.data as { source?: unknown }).source;
        if (typeof source !== "string" || !source.trim()) return fail(`${called(target)} has no script text to split yet.`);
        d.emit({ kind: "parse_script", nodeId: target.id });
        return `Splitting ${called(target)} into shots on the canvas.`;
      },
    }),
  },
  {
    name: "open_node", reads: "the canvas", changes: ["open_node"], paid: false,
    tool: (d) => ({
      description: "Pan to a node and open its detail panel. Changes nothing.",
      label: "Opening the node…",
      schema: z.object({ node: nodeArg }),
      run: async (args) => {
        const { node } = args as { node: string };
        const target = find(d, node);
        if (!target) return nowhere(node);
        d.emit({ kind: "open_node", nodeId: target.id });
        return `Opened ${called(target)}.`;
      },
    }),
  },
  {
    name: "connect_nodes", reads: "the canvas and its connections", changes: ["connect"], paid: false,
    tool: (d) => ({
      description: "Connect each `from` node into the `to` node, with the same checks as a connection drawn by hand.",
      label: "Connecting nodes…",
      schema: z.object({ from: z.array(nodeArg).min(1).max(20), to: nodeArg }),
      run: async (args) => {
        const { from, to } = args as { from: string[]; to: string };
        const plan = planConnections(from.map((r) => handleFor(d, r)), handleFor(d, to), nodesOf(d), d.snap.edges);
        if (!plan.target) return nowhere(to);
        const target = plan.target;
        const refused = [
          ...plan.rejected.map((r) => `${r.handle}: ${r.reason}`),
          ...plan.unknown.map((h) => `${h}: there is no such node on this canvas.`),
        ];
        if (plan.wired.length === 0) return fail(`nothing was connected to ${called(target)}. ${refused.join(" ")}`);
        const ids = plan.wired.map((w) => w.sourceId);
        d.emit({ kind: "connect", from: ids, to: target.id });
        for (const source of ids) d.snap.edges.push({ id: `copilot-${source}-${target.id}`, source, target: target.id });
        const wired = `Connected ${plan.wired.map((w) => w.handle).join(", ")} to ${called(target)}.`;
        return refused.length ? `${wired} Not connected: ${refused.join(" ")}` : wired;
      },
    }),
  },
  {
    name: "set_shot_action", reads: "the shot's action", changes: ["set_field"], paid: false,
    tool: (d) => ({
      description: "Replace a Shot node's action (what happens in the shot) with new text. Write the whole action, keeping what was not asked about.",
      label: "Changing the shot's action…",
      schema: z.object({ node: nodeArg, text: fieldText }),
      run: async (args) => {
        const { node, text } = args as { node: string; text: string };
        const target = find(d, node);
        if (!target) return nowhere(node);
        if (fieldOf(target.type) !== "shot.action") return fail(`${called(target)} is not a Shot node.`);
        const row = rowOf(d, target.id)!;
        const before = shotAction(row.data ?? {});
        if (text === before) return ALREADY;
        d.emit({ kind: "set_field", nodeId: target.id, field: "shot.action", before, after: text });
        replaceRow(d, target.id, (r) => ({ ...r, data: { ...r.data, ...shotActionPatch(r.data ?? {}, text) } }));
        return `Changed ${called(target)}'s action.`;
      },
    }),
  },
  {
    name: "set_prompt", reads: "the prompt's generated text", changes: ["set_field"], paid: false,
    tool: (d) => ({
      description: "Replace the generated prompt of a Prompt or Motion Prompt node (the text the image or video model is sent). Write the whole prompt, keeping what was not asked about. Never presses Generate.",
      label: "Changing the prompt…",
      schema: z.object({ node: nodeArg, text: fieldText }),
      run: async (args) => {
        const { node, text } = args as { node: string; text: string };
        const target = find(d, node);
        if (!target) return nowhere(node);
        if (fieldOf(target.type) !== "prompt.text") return fail(`${called(target)} is not a Prompt or Motion Prompt node.`);
        const row = rowOf(d, target.id)!;
        const before = promptText(row.active?.output);
        if (before === null) return fail(NOT_GENERATED);
        // A prompt rewritten whole that the model saw only part of would lose its end.
        const tooLong = unseen(d, target.id, before);
        if (tooLong) return fail(tooLong);
        if (text === before) return ALREADY;
        d.emit({ kind: "set_field", nodeId: target.id, field: "prompt.text", before, after: text });
        replaceRow(d, target.id, (r) => ({ ...r, active: { ...r.active, output: text } }));
        return `Changed ${called(target)}'s prompt.`;
      },
    }),
  },
  {
    name: "add_reference", reads: "the pictures attached to this message", changes: ["add_reference"], paid: false,
    tool: (d) => ({
      description: "Put a picture attached to this message on the canvas as a File node connected into the node it is a reference for. Only when the person asked for it to be a reference, and for which node.",
      label: "Adding the picture as a reference…",
      schema: z.object({ picture: z.string().min(1).describe("The picture's id."), to: nodeArg }),
      run: async (args) => {
        const { picture, to } = args as { picture: string; to: string };
        const attachment = d.images.find((a) => a.id === picture && a.kind === "image" && a.url);
        if (!attachment) return fail("no picture with that id is attached to this message.");
        const target = find(d, to);
        if (!target) return nowhere(to);
        const id = d.newId();
        const refusal = connectionRefusal({ id, type: "file" }, target, nodesOf(d), d.snap.edges);
        if (refusal) return fail(refusal);
        d.emit({ kind: "add_reference", id, attachment, to: target.id });
        remember(d, id, "file", { filename: attachment.name });
        d.snap.edges.push({ id: `copilot-${id}-${target.id}`, source: id, target: target.id });
        return `Added ${attachment.name} as a reference for ${called(target)}.`;
      },
    }),
  },
  {
    name: "look_at_picture", reads: "the pictures attached to this message", changes: [], paid: false,
    tool: (d) => ({
      description: "Look at a picture attached to this message, to describe it. Changes nothing.",
      label: "Looking at the picture…",
      schema: z.object({ picture: z.string().min(1).describe("The picture's id.") }),
      run: async (args) => {
        const { picture } = args as { picture: string };
        if (!d.images.some((a) => a.id === picture && a.kind === "image")) return fail("no picture with that id is attached to this message.");
        return "The picture is attached to this message; describe what you see.";
      },
    }),
  },
  {
    name: "start_image_for_shot", reads: "the canvas", changes: ["start_guided"], paid: false,
    tool: (d) => ({
      description: "Start the guided image-for-shot run: a prompt node is added, wired from the shot and its references, and opened; the person writes and generates the prompt; then an image node is added for the person to generate. Ask first when you cannot tell the shot, or whether to use references.",
      label: "Starting an image for the shot…",
      schema: z.object({
        shot: nodeArg,
        refs: z.union([z.array(nodeArg).min(1).max(10), z.literal("none")]).describe("Reference nodes (File or Draw) by handle, or \"none\"."),
      }),
      run: async (args) => {
        const { shot, refs } = args as { shot: string; refs: string[] | "none" };
        const target = find(d, shot);
        if (!target) return nowhere(shot);
        if (target.type !== "shot") return fail(`${called(target)} is not a Shot node.`);
        const refNodes = refs === "none" ? [] : refs.map((r) => ({ r, node: find(d, r) }));
        const missing = refNodes.filter((x) => !x.node).map((x) => x.r);
        if (missing.length) return nowhere(missing.join(", "));
        const handle = nodeHandle(target);
        // The runner's slots are handles (playbooks.ts); the card names the shot by that handle.
        d.emit({ kind: "start_guided", playbook: "image-for-shot", slots: { shot: handle, refs: refNodes.map((x) => nodeHandle(x.node!)) } });
        d.labels[handle] = cardName(target);
        return `Started the image-for-shot run for ${called(target)}. A prompt node is added, wired and opened; the person writes and generates the prompt next.`;
      },
    }),
  },
  {
    name: "cancel_guided_run", reads: "nothing", changes: ["cancel_guided"], paid: false,
    tool: (d) => ({
      description: "Stop the image-for-shot run that is going on.",
      label: "Stopping the image-for-shot run…",
      schema: z.object({}),
      run: async () => {
        d.emit({ kind: "cancel_guided" });
        return "Stopped the image-for-shot run.";
      },
    }),
  },
  {
    name: "reply_choices", reads: "the conversation", changes: [], paid: false,
    // Quiet and without a label: a status line would clear the words written beside the buttons.
    tool: (d) => replyChoicesTool((choices) => d.suggest?.(choices)),
  },
];

/** This turn's tools. Each sees the canvas as the turn has changed it so far. */
export function canvasTools(deps: AbilityDeps): Record<string, AgentTool> {
  const live: AbilityDeps = { ...deps, snap: { nodes: [...deps.snap.nodes], edges: [...deps.snap.edges] } };
  return Object.fromEntries(ABILITIES.map((a) => [a.name, a.tool(live)]));
}
