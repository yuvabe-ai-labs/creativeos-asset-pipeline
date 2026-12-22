import { nodeRowToFlow, type AppNode, type NodeWithActive } from "@/lib/canvas-nodes";
import { ADD_NODE_OPTIONS } from "@/lib/canvas-node-options";
import type { PointedCard, ThreadMessage } from "@/lib/journey/thread/schema";
import { describeNode, nodeHandle, nodeLabel, resolveMentions, shotCardLabel } from "@/lib/nodes/describe-node";
import type { ScriptDoc } from "@/lib/scripts/schema";
import { CANVAS_FIELD_MAX_CHARS, CANVAS_KB_MAX_CHARS, CANVAS_MANUAL_ONLY_TYPES, CANVAS_OPEN_FIELD_MAX_CHARS, POINTED_MAX_NODES, CANVAS_SCRIPT_MAX_CHARS, CANVAS_SUMMARY_MAX_NODES } from "./constants";
import { fieldOf, promptText, shotAction } from "./fields";
import type { CanvasInstruction } from "./instructions";

// What the canvas copilot's model reads on a turn (spec §5, §11): the canvas summarised, full fields
// only for the nodes in play, and the brand KB, script and avatars, each bounded and fenced as data.
// Pure.

/** The saved canvas as a turn reads it. */
export type CanvasSnapshot = { nodes: NodeWithActive[]; edges: { id: string; source: string; target: string }[] };
/** The nodes the person is pointing at: open, selected, or @-mentioned; and the node the conversation
 *  last talked about (lastTalkedAbout, D607), which a follow-up's "it" means. */
export type InPlay = { openNodeId: string | null; selectedIds: string[]; mentionedIds: string[]; talkedAboutIds?: string[] };

/** A saved row as the canvas shows it: the active output is `data.parsed` (D19). */
export const flowNode = (n: NodeWithActive): AppNode => nodeRowToFlow(n);

/** How much of a node's field the model is shown: more for the open node, the one being worked on.
 *  A field longer than this is never rewritten, since the model could not see its end. */
export function visibleFieldChars(nodeId: string, openNodeId: string | null | undefined): number {
  return nodeId === openNodeId ? CANVAS_OPEN_FIELD_MAX_CHARS : CANVAS_FIELD_MAX_CHARS;
}

const isPromptType = (type: string | undefined) => fieldOf(type) === "prompt.text";

// A shot as people name it: "Shot 3", the number its card shows.
const SHOT_N = String.raw`shot\s*(\d+)`;
/** A whole reference that names a shot ("Shot 3"), as a tool's node argument may. */
export const SHOT_NAME = new RegExp(`^${SHOT_N}$`, "i");
const SHOT_IN_TEXT = new RegExp(`\\b${SHOT_N}\\b`, "gi");

/** The shots a message names as "shot N" (spec §11: the shot asked about is in play). A number
 *  only counts when exactly one shot on the canvas has it. */
export function namedShotIds(text: string, nodes: { id: string; type?: string; data?: Record<string, unknown> | null }[]): string[] {
  const ids: string[] = [];
  for (const [, n] of text.matchAll(SHOT_IN_TEXT)) {
    const order = Number(n);
    const matches = nodes.filter((node) => node.type === "shot" && node.data?.order === order);
    if (matches.length === 1 && !ids.includes(matches[0].id)) ids.push(matches[0].id);
  }
  return ids;
}

/** What the conversation last talked about (D607): "it", as in spoken language. Walking back from the
 *  newest message, the first that points at a node on this canvas: one named with an @handle or as
 *  "shot N" (by the person or in the copilot's own reply), or one a change card touched. A message
 *  whose nodes are all gone is walked past. Empty when nothing was ever named. */
export function lastTalkedAbout(
  history: ThreadMessage[],
  nodes: { id: string; type?: string; data?: Record<string, unknown> | null }[],
): string[] {
  const onCanvas = new Set(nodes.map((n) => n.id));
  for (const m of [...history].reverse()) {
    const ids = [
      ...resolveMentions(m.content, nodes),
      ...namedShotIds(m.content, nodes),
      ...(m.card?.kind === "canvas" ? m.card.instructions.flatMap(namedBy) : []),
    ].filter((id) => onCanvas.has(id));
    if (ids.length > 0) return [...new Set(ids)];
  }
  return [];
}

/** A turn's nodes in play (D642): what the person points at now (open, selected or mentioned), and
 *  only when none of those is on this canvas, what the conversation last talked about. Selecting
 *  another shot after changing one moves "it" to the selected shot, and the earlier shot is no
 *  longer shown, so it cannot be rewritten by mistake. */
export function turnInPlay(
  snap: CanvasSnapshot,
  history: ThreadMessage[],
  pointed: Omit<InPlay, "talkedAboutIds">,
): InPlay {
  const onCanvas = new Set(snap.nodes.map((n) => n.id));
  const pointing = [pointed.openNodeId, ...pointed.selectedIds, ...pointed.mentionedIds].some((id) => !!id && onCanvas.has(id));
  return { ...pointed, talkedAboutIds: pointing ? [] : lastTalkedAbout(history, snap.nodes) };
}

/** A line for the model on the person's own message (D643): the node they have open, or selected,
 *  as they sent it. The canvas block says the same, but it sits above a history that may be all
 *  about another shot; on the message itself it is what "it" means. Null when nothing on this
 *  canvas is open or selected. Never stored: the thread keeps the person's words only. */
export function pointingNote(snap: CanvasSnapshot, p: InPlay): string | null {
  const at = pointedAt(snap, p);
  if (!at) return null;
  const byId = new Map(snap.nodes.map((n) => [n.id, n]));
  const name = (id: string) => { const n = byId.get(id)!; return `${cardName(flowNode(n))} (${nodeHandle(n)})`; };
  const what = `${at.open ? "open" : "selected"}: ${at.ids.map(name).join(", ")}`;
  return `(From the canvas, not the person.) With this message the person has ${what}. "It" and "this" mean ${at.ids.length === 1 ? "that node" : "those nodes"}, not one talked about earlier.`;
}

/** The nodes the person had in front of them as they sent: the open node, else the selected ones,
 *  only those on this canvas. Null when there is none. */
function pointedAt(snap: CanvasSnapshot, p: InPlay): { open: boolean; ids: string[] } | null {
  const onCanvas = new Set(snap.nodes.map((n) => n.id));
  if (p.openNodeId && onCanvas.has(p.openNodeId)) return { open: true, ids: [p.openNodeId] };
  const selected = [...new Set(p.selectedIds.filter((id) => onCanvas.has(id)))];
  return selected.length > 0 ? { open: false, ids: selected } : null;
}

/** What the person's stored message was about (D647): the same nodes as `pointingNote`, named as the
 *  message box's chips name them (chipLabel), so the thread shows what the box showed. */
export function pointedCard(snap: CanvasSnapshot, p: InPlay): PointedCard | null {
  const at = pointedAt(snap, p);
  if (!at) return null;
  const flows = snap.nodes.map(flowNode);
  const byId = new Map(flows.map((n) => [n.id, n]));
  const nodes = at.ids.slice(0, POINTED_MAX_NODES).map((id) => {
    const n = byId.get(id)!;
    return { id, handle: nodeHandle(n), label: chipLabel(n, flows, snap.edges) };
  });
  return { kind: "pointed", open: at.open, nodes };
}

/** The in-play ids that are on this canvas (an id from elsewhere is dropped), then the shot wired
 *  into each in-play prompt, so "make it moodier" on a prompt also reads its shot. */
export function inPlayIds(snap: CanvasSnapshot, p: InPlay): string[] {
  const byId = new Map(snap.nodes.map((n) => [n.id, n]));
  const asked = [p.openNodeId, ...p.selectedIds, ...p.mentionedIds, ...(p.talkedAboutIds ?? [])].filter((id): id is string => !!id && byId.has(id));
  const ids = [...new Set(asked)];
  for (const id of [...ids]) {
    if (!isPromptType(byId.get(id)?.type)) continue;
    for (const e of snap.edges) {
      if (e.target === id && byId.get(e.source)?.type === "shot" && !ids.includes(e.source)) ids.push(e.source);
    }
  }
  return ids;
}

/** What a thread line calls a node: a shot as its card does ("Shot 3"), anything else (and a shot
 *  with no order yet) by its plain name, `nodeLabel(...).name`. */
export function cardName(node: { id: string; type?: string; data: Record<string, unknown> }): string {
  const order = node.data?.order;
  if (node.type === "shot" && typeof order === "number" && order > 0) return shotCardLabel(order);
  return nodeLabel(node).name;
}

/** What the composer's chip calls a node (spec §6.2): a shot as its card does ("Shot 3"); a node fed
 *  straight from a shot as that shot's, by its type ("Shot 3 · Prompt"); anything else by its plain
 *  name. Thread lines keep cardName. */
export function chipLabel(
  node: { id: string; type?: string; data: Record<string, unknown> },
  nodes: { id: string; type?: string; data: Record<string, unknown> }[],
  edges: { source: string; target: string }[],
): string {
  const cardLabel = (shot: { data: Record<string, unknown> }) =>
    shotCardLabel(typeof shot.data?.order === "number" ? shot.data.order : undefined); // shot-node.tsx's label
  if (node.type === "shot") return cardLabel(node);
  const typeLabel = ADD_NODE_OPTIONS.find((o) => o.type === node.type)?.label;
  const shot = typeLabel
    ? edges.filter((e) => e.target === node.id).map((e) => nodes.find((n) => n.id === e.source)).find((n) => n?.type === "shot")
    : undefined;
  if (!shot || !typeLabel) return nodeLabel(node).name;
  return `${cardLabel(shot)} · ${typeLabel}`;
}

export function nodeLabels(snap: CanvasSnapshot): Record<string, string> {
  return Object.fromEntries(snap.nodes.map((n) => [n.id, cardName(flowNode(n))]));
}

/** The ids and handles one instruction names. */
function namedBy(i: CanvasInstruction): string[] {
  switch (i.kind) {
    case "add_node": return [i.id, ...(i.near ? [i.near] : [])];
    case "create_script_node": return [i.id];
    case "parse_script": case "open_node": case "set_field": return [i.nodeId];
    case "connect": return [...i.from, i.to];
    case "add_reference": return [i.id, i.to];
    case "start_guided": return Object.values(i.slots).flat();
    case "cancel_guided": return [];
  }
}

/** The labels a card keeps: only those its instructions name. */
export function cardLabels(labels: Record<string, string>, instructions: CanvasInstruction[]): Record<string, string> {
  const kept: Record<string, string> = {};
  for (const key of instructions.flatMap(namedBy)) if (Object.hasOwn(labels, key)) kept[key] = labels[key];
  return kept;
}

/** The script page's shots: number, action, spoken line. */
export function renderScriptText(doc: ScriptDoc): string {
  return doc.shots.map((s, i) => `${i + 1}. ${s.visual.trim()}\n   Spoken: ${s.vo.trim() || "(none)"}`).join("\n");
}

const cut = (text: string, max: number) => (text.length > max ? `${text.slice(0, max)}… (cut)` : text);
const oneLine = (text: string) => text.replace(/\s+/g, " ").trim();

const TAGS = ["canvas", "brand_kb", "script", "avatars"] as const;
// Any spelling a model might read as one of the fence tags: spaces inside the brackets, attributes,
// self-closing, any case. The name must end there, so "<scripts>" is left alone.
const TAG_RE = new RegExp(`<\\s*/?\\s*(${TAGS.join("|")})(?=[\\s/>])[^>]*>`, "gi");
/** A block of data in its tag. A tag written inside the data is taken out, so the data cannot end its
 *  block early and pass for instructions. */
function fence(tag: (typeof TAGS)[number], body: string): string {
  return `<${tag}>\n${body.replace(TAG_RE, "")}\n</${tag}>`;
}

/** A node's name for the model: a shot as its card calls it, then what it shows ("Shot 3: She
 *  pours the chai"), so a person's "shot 3" can be found; anything else by its plain name. */
function nameFor(flow: AppNode): string {
  const plain = oneLine(describeNode(flow));
  const card = cardName(flow);
  return card === describeNode(flow) ? plain : `${card}: ${plain}`;
}

function summaryLine(n: NodeWithActive): string {
  const flow = flowNode(n);
  return `${nodeHandle(flow)} | ${flow.type} | ${nameFor(flow)} | ${n.id}`;
}

function inPlayBlock(snap: CanvasSnapshot, n: NodeWithActive, p: InPlay): string {
  const why = [
    n.id === p.openNodeId && "open", p.selectedIds.includes(n.id) && "selected", p.mentionedIds.includes(n.id) && "mentioned",
    p.talkedAboutIds?.includes(n.id) && "talked about last",
  ].filter(Boolean);
  const handleOf = (id: string) => {
    const other = snap.nodes.find((m) => m.id === id);
    return other ? `${nodeHandle(other)} (${other.type})` : null;
  };
  const lines = [`${nodeHandle(n)} | ${n.type} | ${nameFor(flowNode(n))}${why.length ? ` | ${why.join(", ")}` : ""}`];
  const field = fieldOf(n.type);
  const max = visibleFieldChars(n.id, p.openNodeId);
  if (field === "shot.action") lines.push(`  Action: ${cut(shotAction(n.data ?? {}), max) || "(empty)"}`);
  if (field === "prompt.text") {
    const text = promptText(n.active?.output);
    lines.push(`  Generated prompt: ${text === null ? "not generated yet" : cut(text, max)}`);
  }
  if (CANVAS_MANUAL_ONLY_TYPES.includes(n.type)) {
    lines.push("  You cannot change this node yet: if asked to, say so and tell the person to make the change on the node by hand.");
  }
  const from = snap.edges.filter((e) => e.target === n.id).map((e) => handleOf(e.source)).filter(Boolean);
  const to = snap.edges.filter((e) => e.source === n.id).map((e) => handleOf(e.target)).filter(Boolean);
  if (from.length) lines.push(`  Fed by: ${from.join(", ")}`);
  if (to.length) lines.push(`  Feeds: ${to.join(", ")}`);
  return lines.join("\n");
}

function canvasText(snap: CanvasSnapshot, p: InPlay): string {
  if (snap.nodes.length === 0) return "The canvas is empty.";
  const listed = snap.nodes.slice(0, CANVAS_SUMMARY_MAX_NODES).map(summaryLine);
  const more = snap.nodes.length - listed.length;
  const parts = [
    `Nodes on this canvas (${snap.nodes.length}), one per line as handle | type | name | id:`,
    ...listed,
    ...(more > 0 ? [`…and ${more} more`] : []),
  ];
  const ids = inPlayIds(snap, p);
  const byId = new Map(snap.nodes.map((n) => [n.id, n]));
  parts.push("");
  parts.push(ids.length
    ? `The nodes in play (open, selected, mentioned, talked about last, or the shot of one of those prompts), with their fields:\n${ids.map((id) => inPlayBlock(snap, byId.get(id)!, p)).join("\n")}`
    : "No node is open, selected, mentioned or talked about.");
  return parts.join("\n");
}

/** Everything the model reads about this canvas, in fenced data blocks. */
export function renderCanvasContext(input: {
  snap: CanvasSnapshot; inPlay: InPlay; kb: string; script: { title: string; text: string } | null; avatars: string;
}): string {
  const script = input.script
    ? `This canvas was made from the script “${input.script.title}”. Its shots:\n${cut(input.script.text, CANVAS_SCRIPT_MAX_CHARS)}`
    : "This canvas was not made from a script.";
  return [
    fence("canvas", canvasText(input.snap, input.inPlay)),
    fence("brand_kb", cut(input.kb, CANVAS_KB_MAX_CHARS) || "This client has no approved brand KB."),
    fence("script", script),
    fence("avatars", input.avatars || "The client has no saved avatars."),
  ].join("\n\n");
}
