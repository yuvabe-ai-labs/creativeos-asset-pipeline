import { runAgent, type AgentEvents, type AgentMessage, type AgentModel, type TraceSink } from "@/lib/journey/agent";
import { VIRTUAL_OPENING_ID, type Attachment, type ThreadMessage } from "@/lib/journey/thread/schema";
import { canvasCopilotSystem } from "@/prompts/canvas-copilot";
import { canvasTools, type AbilityDeps } from "./abilities";
import { CANVAS_CONVERSATION_WINDOW } from "./constants";
import { guidedNoteLine, instructionLine, type CanvasInstruction } from "./instructions";

// One turn of the canvas copilot: one call to the shared agent loop (D509). The tools only emit
// instructions; this file touches no database and is tested with a scripted model.

/** A stored message's words for the model. A canvas card or a guided-run note has no words of its
 *  own, so the model reads its lines: what the editor reported, or "Not confirmed". */
function storedWords(m: ThreadMessage): string {
  if (m.content || !m.card) return withAttachments(m.content, m.attachments);
  if (m.card.kind === "canvas") {
    const card = m.card;
    return card.instructions.map((i, k) => instructionLine(i, card.results?.[k] ?? null, card.labels).text).join("\n");
  }
  if (m.card.kind === "guided") return guidedNoteLine(m.card);
  return "";
}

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
 *  happened beside the copilot's own replies. A reply's card comes after it, so it is looked for in
 *  the whole history, never only the window. */
export function modelHistory(history: ThreadMessage[], window: number): AgentMessage[] {
  const start = Math.max(0, history.length - window);
  return history.slice(start)
    .map((m, i) => {
      const words = storedWords(m);
      return { role: m.role, content: sentNothing(m, history[start + i + 1]) ? `${words}\n${NOTHING_SENT}` : words };
    })
    .filter((m) => m.content.trim() !== "");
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
