import { runAgent, type AgentEvents, type AgentMessage, type AgentModel, type TraceSink } from "@/lib/journey/agent";
import { VIRTUAL_OPENING_ID, type Attachment, type ThreadMessage } from "@/lib/journey/thread/schema";
import { canvasCopilotSystem } from "@/prompts/canvas-copilot";
import { canvasTools, type AbilityDeps } from "./abilities";
import { CANVAS_CONVERSATION_WINDOW } from "./constants";
import { guidedNoteLine, instructionLine, type CanvasCard, type CanvasInstruction } from "./instructions";

// One turn of the canvas copilot: one call to the shared agent loop (D509). The tools only emit
// instructions; this file touches no database and is tested with a scripted model.

/** A stored message's words for the model. A guided-run note has no words of its own, so the model
 *  reads its line. A canvas card has none here: it is replayed as tool calls (replayedCalls). */
function storedWords(m: ThreadMessage): string {
  if (m.content || !m.card) return withAttachments(m.content, m.attachments);
  if (m.card.kind === "guided") return guidedNoteLine(m.card);
  return "";
}

/** The tool call that makes this instruction, as the model would have made it: the tool's name and
 *  its arguments, with nodes named as the card names them. */
function callOf(i: CanvasInstruction, labels: Record<string, string>): { name: string; args: unknown } {
  const node = (id: string) => labels[id] ?? id;
  switch (i.kind) {
    case "set_field": return { name: i.field === "shot.action" ? "set_shot_action" : "set_prompt", args: { node: node(i.nodeId), text: i.after } };
    case "add_node": return { name: "add_node", args: { type: i.type, ...(i.title ? { title: i.title } : {}), ...(i.near ? { near: node(i.near) } : {}) } };
    case "create_script_node": return { name: "create_script_node", args: { title: i.title, from: "message" } };
    case "parse_script": return { name: "parse_script", args: { node: node(i.nodeId) } };
    case "open_node": return { name: "open_node", args: { node: node(i.nodeId) } };
    case "connect": return { name: "connect_nodes", args: { from: i.from.map(node), to: node(i.to) } };
    case "add_reference": return { name: "add_reference", args: { picture: i.attachment.id, to: node(i.to) } };
    case "start_guided": {
      const refs = i.slots.refs;
      return { name: "start_image_for_shot", args: { shot: i.slots.shot, refs: Array.isArray(refs) && refs.length > 0 ? refs : "none" } };
    }
    case "cancel_guided": return { name: "cancel_guided_run", args: {} };
  }
}

/** A card line as a sentence: a failure's reason may already end one. */
const sentence = (text: string) => (/[.!?]$/.test(text) ? text : `${text}.`);

/** A change card as the model reads it (D581): each instruction as the tool call that made it, with
 *  what the editor reported as its result. Never as the copilot's own words: a model copies the
 *  history it is shown, and a change shown as a sentence teaches it to say changes, not make them. */
export function replayedCalls(card: CanvasCard, messageId: string): AgentMessage[] {
  return card.instructions.map((i, k) => ({
    role: "tool" as const, id: `hist-${messageId}-${k}`, ...callOf(i, card.labels),
    output: `Sent to the canvas. ${sentence(instructionLine(i, card.results?.[k] ?? null, card.labels).text)}${card.undone.includes(k) ? " The person undid it later." : ""}`,
  }));
}

const canvasCardOf = (m: ThreadMessage | undefined): CanvasCard | null =>
  m?.role === "assistant" && m.card?.kind === "canvas" ? m.card : null;

/** What the model reads after a reply of its own that no change card follows (D579). */
export const NOTHING_SENT = "(No change was sent to the canvas in this turn.)";

const isOpening = (m: ThreadMessage) => m.opening === true || m.id === VIRTUAL_OPENING_ID;

/** A reply of the copilot's own words whose turn sent the canvas nothing: no canvas card right after
 *  it. Said of every such reply, whatever its words claim: true either way, and nothing reads the
 *  wording (D579). */
function sentNothing(m: ThreadMessage, next: ThreadMessage | undefined): boolean {
  if (m.role !== "assistant" || m.card || !m.content || isOpening(m)) return false;
  return !(next?.role === "assistant" && next.card?.kind === "canvas");
}

/** The stored thread as the model reads it: the last `window` messages, each with what actually
 *  happened beside the copilot's own replies. A change card is replayed as its tool calls, placed
 *  before the reply it follows (the order they happened in). A reply's card comes after it, so it is
 *  looked for in the whole history, never only the window. */
export function modelHistory(history: ThreadMessage[], window: number): AgentMessage[] {
  const start = Math.max(0, history.length - window);
  const out: AgentMessage[] = [];
  history.slice(start).forEach((m, k) => {
    const i = start + k;
    const card = canvasCardOf(m);
    if (card) {
      // Already replayed ahead of its reply, unless that reply is before the window.
      const afterReply = i > start && history[i - 1].role === "assistant" && !history[i - 1].card;
      if (!afterReply) out.push(...replayedCalls(card, m.id));
      return;
    }
    const next = history[i + 1];
    const nextCard = m.role === "assistant" && !m.card ? canvasCardOf(next) : null;
    if (nextCard && next) out.push(...replayedCalls(nextCard, next.id));
    const words = storedWords(m);
    const content = sentNothing(m, next) ? `${words}
${NOTHING_SENT}` : words;
    if (content.trim() !== "") out.push({ role: m.role, content });
  });
  return out;
}

function withAttachments(text: string, attachments: Attachment[], scriptFile?: { name: string } | null): string {
  const pictures = attachments.filter((a) => a.kind === "image").map((a) => `${a.name} (picture id ${a.id})`);
  return [
    text,
    pictures.length ? `Attached pictures: ${pictures.join(", ")}` : "",
    scriptFile ? `Attached script file: ${scriptFile.name} (create_script_node with from: file uses it)` : "",
  ].filter(Boolean).join("\n");
}

export async function runCanvasTurn(input: {
  context: string; history: ThreadMessage[]; text: string; images: Attachment[];
  deps: Omit<AbilityDeps, "emit">; model: AgentModel;
  on?: AgentEvents & { instruction?: (i: CanvasInstruction) => void };
  /** Where the turn reports what it did, for its trace (D521). */
  trace?: TraceSink;
}): Promise<{ reply: string; instructions: CanvasInstruction[]; suggestions: string[] }> {
  const instructions: CanvasInstruction[] = [];
  let suggestions: string[] = [];
  const tools = canvasTools({
    ...input.deps,
    // In order, as each tool accepts its call: the editor carries them out in this order.
    emit: (i) => {
      instructions.push(i);
      input.on?.instruction?.(i);
    },
    suggest: (choices) => { suggestions = choices; },
  });

  const images = input.images.flatMap((a) => (a.url ? [a.url] : []));
  const messages: AgentMessage[] = [
    ...modelHistory(input.history, CANVAS_CONVERSATION_WINDOW),
    { role: "user", content: withAttachments(input.text, input.images, input.deps.scriptFile), ...(images.length ? { images } : {}) },
  ];

  const { text } = await runAgent({
    model: input.model, system: canvasCopilotSystem(input.context), messages, tools,
    on: input.on && { text: input.on.text, reset: input.on.reset, step: input.on.step },
    trace: input.trace,
  });
  return { reply: text, instructions, suggestions };
}
