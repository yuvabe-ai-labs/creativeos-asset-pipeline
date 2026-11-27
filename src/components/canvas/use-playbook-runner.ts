import { useEffect } from "react";
import { isNodeGenerating } from "@/lib/canvas-store";
import { useReactFlow } from "@xyflow/react";
import { useCanvasStore, useCanvasStoreApi } from "./canvas-store-provider";
import { useCanvasEditable } from "./canvas-editable-context";
import { PLAYBOOKS, type SlotValue } from "@/lib/copilot/playbooks";
import { advanceRun, isLive, runStepLabel, startRun, type PlaybookRun, type RunEffects } from "@/lib/copilot/runner";
import { COPILOT_VIEW_ONLY_REPLY } from "@/lib/copilot/actions";
import { guidedNote, runHandles } from "@/lib/canvas-copilot/guided";
import type { GuidedNote } from "@/lib/canvas-copilot/instructions";
import { planConnections, resolveNodeTarget } from "@/lib/canvas-copilot/targets";

/** The ids a run made between two of its checkpoints, oldest first. */
const madeSince = (before: PlaybookRun, after: PlaybookRun) =>
  Object.values(after.created).filter((id) => !Object.values(before.created).includes(id));

// The playbook runner's impure shell (runner spec §2.3): recipes over the store's existing verbs,
// and the level-triggered "eyes" (P6) that move a run on when the person's step is done. The
// checkpoint lives in the canvas store. The copilot starts a run with every slot given (D575); what
// follows a person's step is carried out here, by code, and told to the thread through `onNote`.
export function usePlaybookRunner(onNote: (note: GuidedNote) => void) {
  const storeApi = useCanvasStoreApi();
  const canEdit = useCanvasEditable();
  const { setCenter } = useReactFlow();
  // Reactive read of ONLY the status — re-arms the subscription effect on pause/resume.
  const runStatus = useCanvasStore((s) => s.playbookRun?.status);

  const effects = (): RunEffects => {
    const state = () => storeApi.getState();
    return {
      resolve: (handle) => resolveNodeTarget(state().nodes, handle),
      node: (id) => state().nodes.find((x) => x.id === id) ?? null,
      recipes: {
        createNode: (type, position, title) => {
          const id = crypto.randomUUID();
          state().addNode(type, position, id);
          if (title) state().updateNodeData(id, { title });
          return id;
        },
        connect: (fromHandles, toHandle) => {
          const s = state();
          const plan = planConnections(fromHandles, toHandle, s.nodes, s.edges, (id) => isNodeGenerating(s, id));
          if (!plan.target) return { wired: [], rejected: [], unknown: fromHandles };
          plan.wired.forEach((w) => s.connectNodes(w.sourceId, plan.target!.id));
          return {
            wired: plan.wired.map((w) => w.handle),
            rejected: plan.rejected.map((r) => r.handle),
            unknown: plan.unknown,
          };
        },
        open: (id) => {
          const node = state().nodes.find((x) => x.id === id);
          if (node) setCenter(node.position.x + 120, node.position.y + 60, { zoom: 1, duration: 500 });
          state().setFocusedNodeId(id);
        },
      },
    };
  };

  // The run's shot first (the thread's line names it), then the nodes it made.
  const handles = (run: PlaybookRun, ids: string[]) => runHandles(run, ids, storeApi.getState().nodes);

  // The eyes (P6): active ONLY while waiting-human. The subscription is the wake-up (edge); the
  // predicate over CURRENT state is the decision (level). Missed or duplicate wake-ups are harmless:
  // the check re-reads the status first (idempotent), and the immediate check() catches the
  // pre-completed step.
  useEffect(() => {
    if (runStatus !== "waiting-human") return;
    const check = () => {
      const state = storeApi.getState();
      const run = state.playbookRun;
      if (!run || run.status !== "waiting-human") return;
      const playbook = PLAYBOOKS[run.playbook];
      const step = playbook?.steps[run.stepIndex];
      if (!step || step.actor !== "human") return;
      const watched = step.watchId(run);
      if (watched && !state.nodes.some((n) => n.id === watched)) {
        state.patchPlaybookRun({ status: "cancelled" });
        onNote(guidedNote("cancelled", step.label, handles(run, [])));
        return;
      }
      if (!step.done({ nodes: state.nodes, edges: state.edges }, run)) return;
      // Publish the advance BEFORE running any recipe: recipes write the store, which re-fires this
      // subscription synchronously, and flipping the status to "running" first is what makes that
      // re-entrant call a no-op. Without it, the stale "waiting-human" + still-true predicate
      // re-advances on every node the next step creates (observed: a stack of duplicate image nodes).
      const passed: PlaybookRun = { ...run, status: "running", stepIndex: run.stepIndex + 1, log: [...run.log, step.label] };
      state.setPlaybookRun(passed);
      const { run: next, failed } = advanceRun(playbook, passed, effects());
      storeApi.getState().setPlaybookRun(next);
      if (failed) onNote(guidedNote("cancelled", failed.label, handles(next, madeSince(run, next))));
      else if (next.status === "done") onNote(guidedNote("done", runStepLabel(playbook, next), handles(next, Object.values(next.created))));
      else onNote(guidedNote("advanced", step.label, handles(next, madeSince(run, next))));
    };
    check(); // level-triggered: the predicate may ALREADY be true on arrival
    return storeApi.subscribe(check);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [runStatus]);

  /** Starts a run with the slots the copilot gathered and carries out its first steps. Returns why
   *  it did not start, or null when it did (it is then waiting on the person). */
  function startPlaybook(name: string, slots: Record<string, SlotValue>): string | null {
    const playbook = PLAYBOOKS[name];
    if (!playbook) return `There is no "${name}" run.`;
    if (!canEdit) return COPILOT_VIEW_ONLY_REPLY;
    const state = storeApi.getState();
    if (isLive(state.playbookRun)) return `"${state.playbookRun!.title}" is still going. Finish it, or ask me to stop it first.`;
    const started = startRun(playbook, slots);
    if ("refusal" in started) return started.refusal;
    state.setPlaybookRun(started.run);
    const { run, failed } = advanceRun(playbook, started.run, effects());
    storeApi.getState().setPlaybookRun(run);
    if (failed) return `I had to stop at "${failed.label}": ${failed.reason} Anything I already made stays on the canvas.`;
    // The person's first step begins now: the line after the copilot's last step says what it is.
    if (run.status === "waiting-human" && run.stepIndex > 0) {
      onNote(guidedNote("advanced", playbook.steps[run.stepIndex - 1].label, handles(run, Object.values(run.created))));
    }
    return null;
  }

  // Cancel keeps created nodes — they're real work; delete is one click (spec §2.3).
  function cancelRun() {
    const state = storeApi.getState();
    const run = state.playbookRun;
    if (!run || !isLive(run)) return;
    state.patchPlaybookRun({ status: "cancelled" });
    const playbook = PLAYBOOKS[run.playbook];
    if (playbook) onNote(guidedNote("cancelled", runStepLabel(playbook, run), handles(run, [])));
  }

  return { startPlaybook, cancelRun };
}
