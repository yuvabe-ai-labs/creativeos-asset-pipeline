import { z } from "zod";
import { attachmentSchema } from "@/lib/journey/thread/attachment";
import { ADD_NODE_OPTIONS } from "@/lib/canvas-node-options";
import { imageForShot } from "@/lib/copilot/playbooks";
import { ADDABLE_NODE_TYPES } from "./constants";

/** What the copilot's server asks the browser to do on the canvas, one small step each. */
export const canvasInstructionSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("add_node"), id: z.uuid(), type: z.enum(ADDABLE_NODE_TYPES), title: z.string().optional(), near: z.string().optional() }),
  z.object({ kind: z.literal("create_script_node"), id: z.uuid(), title: z.string(), source: z.string() }),
  z.object({ kind: z.literal("parse_script"), nodeId: z.string() }),
  z.object({ kind: z.literal("open_node"), nodeId: z.string() }),
  z.object({ kind: z.literal("connect"), from: z.array(z.string()).min(1), to: z.string() }),
  z.object({ kind: z.literal("set_field"), nodeId: z.string(), field: z.enum(["shot.action", "prompt.text"]), before: z.string(), after: z.string() }),
  z.object({ kind: z.literal("add_reference"), id: z.uuid(), attachment: attachmentSchema, to: z.string() }),
  z.object({ kind: z.literal("start_guided"), playbook: z.literal("image-for-shot"), slots: z.record(z.string(), z.union([z.string(), z.array(z.string())])) }),
  z.object({ kind: z.literal("cancel_guided") }),
]);
export type CanvasInstruction = z.infer<typeof canvasInstructionSchema>;

/** What the browser reports back for one instruction. */
export const instructionResultSchema = z.union([
  z.object({ ok: z.literal(true) }),
  z.object({ ok: z.literal(false), reason: z.string().max(300) }),
]);
export type InstructionResult = z.infer<typeof instructionResultSchema>;

export const canvasCardSchema = z.object({
  kind: z.literal("canvas"),
  instructions: z.array(canvasInstructionSchema),
  /** Node id → "Shot 3 · Prompt", captured at turn time. */
  labels: z.record(z.string(), z.string()),
  /** Null until the browser confirms. */
  results: z.array(instructionResultSchema).nullable(),
  undone: z.array(z.number().int()),
});
export type CanvasCard = z.infer<typeof canvasCardSchema>;

/** The only labels a note may carry: the playbook's own, never browser text. */
const PLAYBOOK_STEP_LABELS: ReadonlySet<string> = new Set(imageForShot.steps.map((st) => st.label));
const HANDLE = /^[A-Z]+-[0-9A-F]{4}$/;

export const guidedNoteSchema = z.object({
  kind: z.literal("guided"),
  step: z.enum(["advanced", "done", "cancelled", "stopped"]),
  playbook: z.literal("image-for-shot"),
  /** The step's label from playbooks.ts, e.g. "Prompt generated". */
  label: z.string().refine((l) => PLAYBOOK_STEP_LABELS.has(l), "Not a step of this playbook"),
  /** Node handles as nodeHandle makes them, e.g. "SHOT-08F1". */
  handles: z.array(z.string().regex(HANDLE)).max(10),
});
export type GuidedNote = z.infer<typeof guidedNoteSchema>;

export type CardLine = { text: string; state: "done" | "failed" | "unconfirmed" };

type Labels = Record<string, string>;
const label = (labels: Labels, id: string) => labels[id] ?? "a node";
const typeLabel = (type: string) => ADD_NODE_OPTIONS.find((o) => o.type === type)?.label ?? type;

/** Both phrasings of each kind, side by side: what happened, and what was asked. */
const COPY: { [K in CanvasInstruction["kind"]]: (i: Extract<CanvasInstruction, { kind: K }>, l: Labels) => { done: string; imperative: string } } = {
  set_field: (i, l) => {
    const what = i.field === "shot.action" ? "action" : "prompt";
    return { done: `Changed ${label(l, i.nodeId)}'s ${what}`, imperative: `change ${label(l, i.nodeId)}'s ${what}` };
  },
  add_node: (i) => ({ done: `Added a ${typeLabel(i.type)}`, imperative: `add a ${typeLabel(i.type)} node` }),
  create_script_node: (i) => ({ done: `Added the script “${i.title}”`, imperative: `add the script “${i.title}”` }),
  parse_script: (i, l) => ({ done: `Split ${label(l, i.nodeId)} into shots`, imperative: `split ${label(l, i.nodeId)} into shots` }),
  open_node: (i, l) => ({ done: `Opened ${label(l, i.nodeId)}`, imperative: `open ${label(l, i.nodeId)}` }),
  connect: (i, l) => {
    const text = `${i.from.map((id) => label(l, id)).join(", ")} to ${label(l, i.to)}`;
    return { done: `Connected ${text}`, imperative: `connect ${text}` };
  },
  add_reference: (i, l) => ({
    done: `Added ${i.attachment.name} as a reference for ${label(l, i.to)}`,
    imperative: `add ${i.attachment.name} as a reference for ${label(l, i.to)}`,
  }),
  start_guided: (i, l) => {
    const shot = i.slots.shot;
    const name = label(l, typeof shot === "string" ? shot : "");
    return { done: `Started an image for ${name}`, imperative: `start an image for ${name}` };
  },
  cancel_guided: () => ({ done: "Stopped the image-for-shot run", imperative: "stop the image-for-shot run" }),
};

/** One line of the card, worded by code from what the browser reported. */
export function instructionLine(i: CanvasInstruction, result: InstructionResult | null, labels: Labels): CardLine {
  const { done, imperative } = (COPY[i.kind] as (i: CanvasInstruction, l: Labels) => { done: string; imperative: string })(i, labels);
  if (result === null) return { text: `Not confirmed on the canvas: ${imperative}`, state: "unconfirmed" };
  if (!result.ok) return { text: `Couldn't ${imperative}: ${result.reason}`, state: "failed" };
  return { text: done, state: "done" };
}

const GUIDED_PREFIX: Record<GuidedNote["step"], string> = {
  advanced: "Image for a shot: ",
  done: "Image for a shot finished: ",
  cancelled: "Image for a shot cancelled: ",
  stopped: "Image for a shot stopped: ",
};

/** The line a guided run leaves in the thread. */
export function guidedNoteLine(note: GuidedNote): string {
  return `${GUIDED_PREFIX[note.step]}${note.label}`;
}

export type UndoState = "available" | "undone" | "changed-since" | "none";

/** Whether a field change can be undone: `current` is what the field holds now, null if the node is gone. */
export function undoState(card: CanvasCard, index: number, current: string | null): UndoState {
  const i = card.instructions[index];
  const r = card.results?.[index];
  if (!i || i.kind !== "set_field" || !r || !r.ok) return "none";
  if (card.undone.includes(index)) return "undone";
  return current !== i.after ? "changed-since" : "available";
}
