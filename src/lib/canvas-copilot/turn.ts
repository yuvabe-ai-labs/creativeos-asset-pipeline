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
  // A person's message is their words whatever its card: a `pointed` card is for the thread (D647).
  if (m.content || !m.card || m.card.kind === "pointed") return withAttachments(m.content, m.attachments);
  if (m.card.kind === "guided") return guidedNoteLine(m.card);
  return "";
}

/** The tool call that makes this instruction, as the model would have made it: the tool's name and
 *  its arguments. */
function callOf(i: CanvasInstruction): { name: string; args: unknown } {
  // A node by its id: the one form every tool resolves. A card's label is a display name, which a
  // tool would refuse, and a model copies the argument forms its history shows (review fix).
  const node = (id: string) => id;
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

/** A change card as the model reads it (D610): each instruction as the tool call that made it, with
 *  what the editor reported as its result. Never as the copilot's own words: a model copies the
 *  history it is shown, and a change shown as a sentence teaches it to say changes, not make them. */
export function replayedCalls(card: CanvasCard, messageId: string): AgentMessage[] {
  return card.instructions.map((i, k) => ({
    role: "tool" as const, id: `hist-${messageId}-${k}`, ...callOf(i),
    output: `Sent to the canvas. ${sentence(instructionLine(i, card.results?.[k] ?? null, card.labels).text)}${card.undone.includes(k) ? " The person undid it later." : ""}`,
  }));
}

const canvasCardOf = (m: ThreadMessage | undefined): CanvasCard | null =>
  m?.role === "assistant" && m.card?.kind === "canvas" ? m.card : null;

/** What the model reads after a reply of its own that no change card follows (D608). */
export const NOTHING_SENT = "(No change was sent to the canvas in this turn.)";

const isOpening = (m: ThreadMessage) => m.opening === true || m.id === VIRTUAL_OPENING_ID;

/** A reply of the copilot's own words whose turn sent the canvas nothing: no canvas card right after
 *  it. Said of every such reply, whatever its words claim: true either way, and nothing reads the
 *  wording (D608). */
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

/** What the model is told when its reply claimed a change no tool call made (D611). */
export const CLAIMED_NOT_SENT = "(From the canvas, not the person.) You said you sent a change, but you called no tool this turn, so nothing was sent. If the person asked for a change, call the tool now. Otherwise tell them plainly that nothing was changed.";
/** The reply when the model claims a change twice with no tool called. */
export const NOTHING_CHANGED_REPLY = "I didn't change anything on the canvas. Tell me what to change and I'll send it.";

// The phrasing the prompt tells the model to use for a change it sent ("I've sent …", "sent … to the
// canvas"). Narrow on purpose: a false alarm costs one more model call, never a wrong change.
const CLAIMS = [/\b(?:i've|i have|i)\s+(?:just\s+|now\s+)?sent\b/i, /\bsent\b[^.?!]{0,80}\bto the canvas\b/i];
// A sentence that says nothing was sent, offers to send, or sets a condition is not a claim: an honest
// "nothing was sent to the canvas, open the shot and ask again" must reach the person (review fix).
const NOT_A_CLAIM = /\b(?:no|not|nothing|never|once|if|when|until|unless|want|can|could|should|shall|would|will)\b|n't\b/i;
/** Whether a reply says a change was sent to the canvas. Judged a sentence at a time. */
export function claimsSent(text: string): boolean {
  const plain = text.replace(/[’‘]/g, "'");
  return plain.split(/(?<=[.?!])\s+|\n+/).some((s) => !NOT_A_CLAIM.test(s) && CLAIMS.some((re) => re.test(s)));
}

export async function runCanvasTurn(input: {
  context: string; history: ThreadMessage[]; text: string; images: Attachment[];
  /** What the person has open or selected, put on their message for the model only (D643). */
  pointing?: string | null;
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
    { role: "user", content: [withAttachments(input.text, input.images, input.deps.scriptFile), input.pointing].filter(Boolean).join("\n"), ...(images.length ? { images } : {}) },
  ];

  const ask = (asked: AgentMessage[]) => runAgent({
    model: input.model, system: canvasCopilotSystem(input.context), messages: asked, tools,
    on: input.on && { text: input.on.text, reset: input.on.reset, step: input.on.step },
    trace: input.trace,
  });
  const { text } = await ask(messages);
  // The claim check (D611). Nothing forces the model to call a tool, so a reply that says a change
  // was sent when none was is not passed on: its streamed words are cleared and the model is asked
  // once more. A change it then makes is emitted like any other. Once only.
  if (instructions.length > 0 || !claimsSent(text)) return { reply: text, instructions, suggestions };
  input.trace?.choice({ tool: "claim_check", args: { draft: text }, output: "The reply said a change was sent, but no tool was called. Asked once more." });
  input.on?.reset?.();
  // The draft's reply buttons belonged to the reply that is not shown.
  suggestions = [];
  const again = await ask([...messages, { role: "assistant", content: text }, { role: "user", content: CLAIMED_NOT_SENT }]);
  if (instructions.length === 0 && claimsSent(again.text)) {
    input.on?.reset?.();
    input.on?.text?.(NOTHING_CHANGED_REPLY);
    return { reply: NOTHING_CHANGED_REPLY, instructions, suggestions };
  }
  return { reply: again.text, instructions, suggestions };
}
