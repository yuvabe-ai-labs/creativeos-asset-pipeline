import type { Playbook, PlaybookStep, RunContext, SlotSpec, SlotValue } from "./playbooks";

// One short line for a person who may start a run but cannot change this canvas.
export const COPILOT_VIEW_ONLY_REPLY = "This canvas is view only for you, so I can't change it.";

// The pure half of the playbook runner (spec §2.3, §5): frame completeness, the start, the
// advance decision and the advance itself, all functions of their inputs, unit-tested, no
// store/fetch/React anywhere. The copilot gathers every slot before it starts a run (D604), so
// nothing here asks for one.

// The checkpoint (P5): a small object in the canvas store. "Pause" is the cursor
// (stepIndex) not advancing; "resume" is a subscription firing.
export type PlaybookRun = {
  playbook: string;
  title: string; // e.g. "Image for SHOT-557C"
  slots: Record<string, SlotValue>;
  created: Record<string, string>; // ids the run created ("promptNodeId", …)
  stepIndex: number;
  status: "running" | "waiting-human" | "done" | "cancelled";
  log: string[]; // past-tense "✓" lines for completed steps (with handles)
};

/** A run that is still going: carrying out its steps, or waiting on the person. */
export function isLive(run: PlaybookRun | null | undefined): boolean {
  return run?.status === "running" || run?.status === "waiting-human";
}

// Frame completeness is checked by CODE, not the model (spec §2.2). An empty
// array counts as filled — "none" was a real answer, not a missing one.
export function missingSlots(
  playbook: Playbook,
  slots: Record<string, SlotValue>,
): SlotSpec[] {
  return playbook.slots.filter((s) => s.required && slots[s.key] === undefined);
}

/** A run from the slots the copilot gathered, at its first step; or why it cannot start. */
export function startRun(
  playbook: Playbook,
  slots: Record<string, SlotValue>,
): { run: PlaybookRun } | { refusal: string } {
  const missing = missingSlots(playbook, slots);
  if (missing.length > 0) return { refusal: `The run needs ${missing.map((s) => s.key).join(" and ")}.` };
  return {
    run: { playbook: playbook.name, title: playbook.title(slots), slots, created: {}, stepIndex: 0, status: "running", log: [] },
  };
}

export type RunnerAction =
  | { kind: "run-step"; step: Extract<PlaybookStep, { actor: "copilot" }> }
  | { kind: "wait-human"; step: Extract<PlaybookStep, { actor: "human" }> }
  | { kind: "done" };

// The advance decision — what the cursor position means.
export function nextAction(playbook: Playbook, run: PlaybookRun): RunnerAction {
  const step = playbook.steps[run.stepIndex];
  if (!step) return { kind: "done" };
  return step.actor === "copilot"
    ? { kind: "run-step", step }
    : { kind: "wait-human", step };
}

/** What a copilot step may do, handed in by the runner's shell (use-playbook-runner.ts). */
export type RunEffects = Pick<RunContext, "resolve" | "node" | "recipes">;

/** The run after advancing, and the step that could not be carried out, if one could not. */
export type Advanced = { run: PlaybookRun; failed: { label: string; reason: string } | null };

// The advance loop (spec §2.3): carry out copilot steps from the cursor until a human step or the
// end. Synchronous: every recipe is a synchronous store write. A step that throws cancels the run
// where it stands; what earlier steps made stays on the canvas.
export function advanceRun(playbook: Playbook, start: PlaybookRun, effects: RunEffects): Advanced {
  const created = { ...start.created };
  const log = [...start.log];
  let stepIndex = start.stepIndex;
  const at = (status: PlaybookRun["status"]): PlaybookRun => ({ ...start, stepIndex, created: { ...created }, log: [...log], status });
  for (;;) {
    const act = nextAction(playbook, at(start.status));
    if (act.kind === "done") return { run: at("done"), failed: null };
    if (act.kind === "wait-human") return { run: at("waiting-human"), failed: null };
    const ctx: RunContext = { ...effects, slots: start.slots, created, remember: (k, id) => void (created[k] = id) };
    try {
      log.push(act.step.run(ctx));
      stepIndex += 1;
    } catch (e) {
      const reason = e instanceof Error && e.message ? e.message : "something went wrong.";
      return { run: at("cancelled"), failed: { label: act.step.label, reason } };
    }
  }
}

/** The step a run is at, or its last step once it is past the end: what its notes are labelled. */
export function runStepLabel(playbook: Playbook, run: PlaybookRun): string {
  const steps = playbook.steps;
  return steps[Math.min(run.stepIndex, steps.length - 1)].label;
}

// Defensive parse of model-written slot args (mirrors the route's arg guarding):
// keep non-empty trimmed strings and string arrays, drop everything else.
export function normalizeSlots(raw: unknown): Record<string, SlotValue> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const out: Record<string, SlotValue> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof v === "string") {
      if (v.trim()) out[k] = v.trim();
    } else if (Array.isArray(v)) {
      const arr = v
        .filter((x): x is string => typeof x === "string" && x.trim().length > 0)
        .map((x) => x.trim());
      if (arr.length) out[k] = arr;
    }
  }
  return out;
}
