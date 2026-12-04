import { describe, it, expect } from "vitest";
import {
  missingSlots,
  nextAction,
  normalizeSlots,
  startRun,
  advanceRun,
  isLive,
  runStepLabel,
  type PlaybookRun,
  type RunEffects,
} from "./runner";
import { imageForShot } from "./playbooks";
import { resolveNodeTarget } from "@/lib/canvas-copilot/targets";
import type { AppNode } from "@/lib/canvas-nodes";

const n = (id: string, type: string, data: Record<string, unknown> = {}): AppNode =>
  ({ id, type, position: { x: 0, y: 0 }, data }) as AppNode;

const baseRun = (over: Partial<PlaybookRun>): PlaybookRun => ({
  playbook: "image-for-shot",
  title: "Image for SHOT-AAAA",
  slots: {},
  created: {},
  stepIndex: 0,
  status: "running",
  log: [],
  ...over,
});

// Effects over an in-memory canvas: created nodes land in `nodes`, connects always wire.
function fakeEffects(nodes: AppNode[]) {
  let seq = 0;
  const opened: string[] = [];
  const effects: RunEffects = {
    resolve: (h) => resolveNodeTarget(nodes, h),
    node: (id) => nodes.find((x) => x.id === id) ?? null,
    recipes: {
      createNode: (type) => {
        const id = `${String(seq++).padStart(4, "b")}0000-0000`;
        nodes.push(n(id, type));
        return id;
      },
      connect: (from) => ({ wired: from, rejected: [], unknown: [] }),
      open: (id) => void opened.push(id),
    },
  };
  return { effects, opened };
}

const SHOT = n("aaaa1111-0000-0000-0000-000000000000", "shot");

describe("missingSlots", () => {
  it("lists required slots with no value, in playbook order", () => {
    expect(missingSlots(imageForShot, {}).map((s) => s.key)).toEqual(["shot", "refs"]);
    expect(missingSlots(imageForShot, { shot: "SHOT-1A2B" }).map((s) => s.key)).toEqual(["refs"]);
  });
  it("an empty array IS a value ('none' was the answer)", () => {
    expect(missingSlots(imageForShot, { shot: "SHOT-1A2B", refs: [] })).toEqual([]);
  });
});

describe("startRun: the copilot hands over both slots, so nothing is asked", () => {
  it("starts running at the first step", () => {
    const started = startRun(imageForShot, { shot: "SHOT-AAAA", refs: [] });
    expect(started).toEqual({
      run: {
        playbook: "image-for-shot",
        title: "Image for SHOT-AAAA",
        slots: { shot: "SHOT-AAAA", refs: [] },
        created: {},
        stepIndex: 0,
        status: "running",
        log: [],
      },
    });
  });

  it("refuses, naming what is missing, rather than asking for it", () => {
    expect(startRun(imageForShot, { shot: "SHOT-AAAA" })).toEqual({ refusal: "The run needs refs." });
    expect(startRun(imageForShot, {})).toEqual({ refusal: "The run needs shot and refs." });
  });

  it("has no eliciting status any more", () => {
    const statuses: PlaybookRun["status"][] = ["running", "waiting-human", "done", "cancelled"];
    expect(statuses.filter((status) => isLive(baseRun({ status })))).toEqual(["running", "waiting-human"]);
    // @ts-expect-error "eliciting" is gone from the run's statuses
    const gone: PlaybookRun["status"] = "eliciting";
    expect(gone).toBe("eliciting");
  });
});

describe("advanceRun: code carries out the copilot's steps up to the person's", () => {
  it("goes straight from the start to the first human step", () => {
    const nodes = [SHOT];
    const { effects, opened } = fakeEffects(nodes);
    const started = startRun(imageForShot, { shot: "SHOT-AAAA", refs: [] });
    if (!("run" in started)) throw new Error("did not start");
    const { run, failed } = advanceRun(imageForShot, started.run, effects);
    expect(failed).toBeNull();
    expect(run.status).toBe("waiting-human");
    expect(run.stepIndex).toBe(3);
    expect(imageForShot.steps[run.stepIndex].label).toBe("Prompt generated");
    expect(run.created.promptNodeId).toBe(nodes[1].id);
    expect(opened).toEqual([nodes[1].id]);
    expect(run.log).toHaveLength(3);
  });

  it("after the person's step, adds the image node and waits again", () => {
    const prompt = n("bbbb0000-0000", "prompt", { parsed: "a prompt" });
    const nodes = [SHOT, prompt];
    const { effects } = fakeEffects(nodes);
    const passed = baseRun({ slots: { shot: "SHOT-AAAA", refs: [] }, created: { promptNodeId: prompt.id }, stepIndex: 4 });
    const { run, failed } = advanceRun(imageForShot, passed, effects);
    expect(failed).toBeNull();
    expect(run.status).toBe("waiting-human");
    expect(run.stepIndex).toBe(5);
    expect(run.created.imageNodeId).toBe(nodes[2].id);
  });

  it("is done past the last step", () => {
    const { effects } = fakeEffects([SHOT]);
    expect(advanceRun(imageForShot, baseRun({ stepIndex: 6 }), effects)).toEqual({
      run: baseRun({ stepIndex: 6, status: "done" }),
      failed: null,
    });
  });

  it("cancels at a step that cannot be carried out, keeping what it made", () => {
    const { effects } = fakeEffects([]);
    const { run, failed } = advanceRun(imageForShot, baseRun({ slots: { shot: "SHOT-AAAA", refs: [] } }), effects);
    expect(run.status).toBe("cancelled");
    expect(run.stepIndex).toBe(0);
    expect(failed).toEqual({ label: "Add the prompt node", reason: "I can't find SHOT-AAAA anymore." });
  });

  it("does not change the run it was given", () => {
    const { effects } = fakeEffects([SHOT]);
    const start = baseRun({ slots: { shot: "SHOT-AAAA", refs: [] } });
    advanceRun(imageForShot, start, effects);
    expect(start).toEqual(baseRun({ slots: { shot: "SHOT-AAAA", refs: [] } }));
  });
});

describe("runStepLabel", () => {
  it("is the step at the cursor, or the last step once past the end", () => {
    expect(runStepLabel(imageForShot, baseRun({ stepIndex: 3 }))).toBe("Prompt generated");
    expect(runStepLabel(imageForShot, baseRun({ stepIndex: 6 }))).toBe("Image generated");
  });
});

describe("nextAction", () => {
  it("copilot step → run-step; human step → wait-human; past the end → done", () => {
    expect(nextAction(imageForShot, baseRun({ stepIndex: 0 })).kind).toBe("run-step");
    expect(nextAction(imageForShot, baseRun({ stepIndex: 3 })).kind).toBe("wait-human");
    expect(nextAction(imageForShot, baseRun({ stepIndex: 6 })).kind).toBe("done");
  });
});

describe("normalizeSlots", () => {
  it("keeps trimmed strings and string arrays, drops junk", () => {
    expect(
      normalizeSlots({ shot: " SHOT-1A2B ", refs: [" FILE-08F1", 3, ""], n: 42, o: {}, e: "  " }),
    ).toEqual({ shot: "SHOT-1A2B", refs: ["FILE-08F1"] });
  });
  it("returns {} for non-objects", () => {
    expect(normalizeSlots(null)).toEqual({});
    expect(normalizeSlots("x")).toEqual({});
  });
});
