import type { ThreadMessage } from "@/lib/journey/thread/schema";
import { imageForShot } from "@/lib/copilot/playbooks";
import { isLive, type PlaybookRun } from "@/lib/copilot/runner";
import { nodeHandle } from "@/lib/nodes/describe-node";
import type { CanvasCard, GuidedNote } from "./instructions";

// A guided run in the canvas thread (D575, spec §5.1): the lines code writes for it, and what the
// thread says about a run that no longer runs. A run lasts while the canvas is open; after a reload
// the thread says it stopped, once, and offers to start it again.

const MAX_HANDLES = 10;

/** A step of the run, as the notes route takes it. `label` is one of the playbook's step labels. */
export function guidedNote(step: GuidedNote["step"], label: string, handles: string[]): GuidedNote {
  return { kind: "guided", step, playbook: "image-for-shot", label, handles: handles.slice(0, MAX_HANDLES) };
}

/** The handles of the nodes with these ids that are on the canvas. */
export function handlesOf(ids: string[], nodes: { id: string; type?: string }[]): string[] {
  return ids.flatMap((id) => {
    const node = nodes.find((n) => n.id === id);
    return node ? [nodeHandle(node)] : [];
  });
}

const ENDS: ReadonlySet<GuidedNote["step"]> = new Set(["done", "cancelled", "stopped"]);
const guidedOf = (m: ThreadMessage): GuidedNote | null => (m.card?.kind === "guided" ? m.card : null);

/** Whether this message is a turn's card that started the run (the canvas reported it ok). */
function startedShot(m: ThreadMessage): string | null {
  if (m.card?.kind !== "canvas") return null;
  const card: CanvasCard = m.card;
  for (const [i, instruction] of card.instructions.entries()) {
    if (instruction.kind !== "start_guided" || card.results?.[i]?.ok !== true) continue;
    const shot = instruction.slots.shot;
    const handle = typeof shot === "string" ? shot : (shot[0] ?? "");
    return card.labels[handle] ?? handle;
  }
  return null;
}

/** The newest start in the thread, and what came after it. */
function newestStart(messages: ThreadMessage[]): { shot: string; after: ThreadMessage[] } | null {
  for (let i = messages.length - 1; i >= 0; i--) {
    const shot = startedShot(messages[i]);
    if (shot !== null) return { shot, after: messages.slice(i + 1) };
  }
  return null;
}

/** The person's step the run was waiting on: the one after the last it passed, else the first. */
function waitingLabel(after: ThreadMessage[]): string {
  const humans = imageForShot.steps.filter((s) => s.actor === "human").map((s) => s.label);
  const passed = after.map(guidedOf).filter((n) => n?.step === "advanced").at(-1)?.label;
  const next = passed === undefined ? 0 : humans.indexOf(passed) + 1;
  return humans[Math.min(next, humans.length - 1)];
}

/** A run the thread started that has not ended there and is not going on now (the canvas was
 *  reloaded mid-run): the shot it was for, and the step it was waiting on. Null otherwise, and null
 *  once the stop is in the thread, so it is said once. */
export function stoppedRun(messages: ThreadMessage[], live: PlaybookRun | null): { shot: string; label: string } | null {
  if (isLive(live)) return null;
  const start = newestStart(messages);
  if (!start) return null;
  if (start.after.some((m) => ENDS.has(guidedOf(m)?.step ?? "advanced"))) return null;
  return { shot: start.shot, label: waitingLabel(start.after) };
}

/** The shot to offer to start again: while the newest line is the stopped run's, and nothing runs. */
export function restartOffer(messages: ThreadMessage[], live: PlaybookRun | null): { shot: string } | null {
  if (isLive(live)) return null;
  const newest = messages.findLast((m) => m.card?.kind !== "canvas");
  if (!newest || guidedOf(newest)?.step !== "stopped") return null;
  const start = newestStart(messages);
  return start ? { shot: start.shot } : null;
}

/** What the "Start it again" chip sends. */
export const restartMessage = (shot: string) => `Start an image for ${shot} again`;
