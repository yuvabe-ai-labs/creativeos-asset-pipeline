import { describe, expect, it } from "vitest";
import type { ThreadMessage } from "@/lib/journey/thread/schema";
import type { PlaybookRun } from "@/lib/copilot/runner";
import type { CanvasCard, GuidedNote, InstructionResult } from "../instructions";
import { guidedNote, handlesOf, restartOffer, runHandles, stoppedRun } from "../guided";

let seq = 0;
const message = (over: Partial<ThreadMessage>): ThreadMessage => ({
  id: `m${seq++}`, role: "assistant", content: "", card: null, attachments: [], suggestions: [], createdAt: "2026-11-27T00:00:00Z", ...over,
});

/** A turn's card that started the run for SHOT-1A2B ("Shot 3"), as the browser reported it. */
const startCard = (result: InstructionResult | null = { ok: true }): ThreadMessage => {
  const card: CanvasCard = {
    kind: "canvas",
    instructions: [{ kind: "start_guided", playbook: "image-for-shot", slots: { shot: "SHOT-1A2B", refs: [] } }],
    labels: { "SHOT-1A2B": "Shot 3" },
    results: result ? [result] : null,
    undone: [],
  };
  return message({ content: "", card });
};
const note = (step: GuidedNote["step"], label = "Prompt generated"): ThreadMessage =>
  message({ content: `Image for a shot: ${label}`, card: { kind: "guided", step, playbook: "image-for-shot", label, handles: [] } });
const user = (content: string) => message({ role: "user", content });

const run = (status: PlaybookRun["status"]): PlaybookRun => ({
  playbook: "image-for-shot", title: "Image for SHOT-1A2B", slots: { shot: "SHOT-1A2B", refs: [] }, created: {}, stepIndex: 3, status, log: [],
});

describe("stoppedRun: a run the thread started that no longer runs", () => {
  it("names the shot of a start with no note after it", () => {
    expect(stoppedRun([user("Make an image for shot 3"), startCard()], null)).toEqual({ shot: "Shot 3", handle: "SHOT-1A2B", label: "Open the prompt editor" });
  });

  it("is null once the run finished", () => {
    expect(stoppedRun([startCard(), note("advanced"), note("done", "Image generated")], null)).toBeNull();
  });

  it("is null while the run is live in this session", () => {
    expect(stoppedRun([startCard()], run("waiting-human"))).toBeNull();
    expect(stoppedRun([startCard()], run("running"))).toBeNull();
  });

  it("is null once the stop is in the thread, so it is said once", () => {
    expect(stoppedRun([startCard(), note("stopped")], null)).toBeNull();
  });

  it("is null after a cancel", () => {
    expect(stoppedRun([startCard(), note("cancelled")], null)).toBeNull();
  });

  it("treats a run that ended in this session (done, cancelled) as not live", () => {
    expect(stoppedRun([startCard()], run("done"))).toEqual({ shot: "Shot 3", handle: "SHOT-1A2B", label: "Open the prompt editor" });
  });

  it("ignores a start the canvas refused or never confirmed", () => {
    expect(stoppedRun([startCard({ ok: false, reason: "mid-run" })], null)).toBeNull();
    expect(stoppedRun([startCard(null)], null)).toBeNull();
  });

  it("reads only the newest start: an older one stopped long ago does not count", () => {
    expect(stoppedRun([startCard(), note("stopped"), startCard(), note("done", "Image generated")], null)).toBeNull();
    expect(stoppedRun([startCard(), note("done", "Image generated"), startCard()], null)).toEqual({ shot: "Shot 3", handle: "SHOT-1A2B", label: "Open the prompt editor" });
  });

  it("names the last step done: the newest advance in the thread", () => {
    expect(stoppedRun([startCard(), note("advanced", "Open the prompt editor")], null)?.label).toBe("Open the prompt editor");
    expect(stoppedRun([startCard(), note("advanced", "Open the prompt editor"), note("advanced", "Prompt generated")], null)?.label).toBe("Prompt generated");
  });

  it("falls back to the handle when the card has no label for the shot", () => {
    const start = startCard();
    (start.card as CanvasCard).labels = {};
    expect(stoppedRun([start], null)?.shot).toBe("SHOT-1A2B");
  });

  it("is null on a thread with no start", () => {
    expect(stoppedRun([user("hi"), message({ content: "Hello" })], null)).toBeNull();
  });
});

describe("restartOffer: the chip under the stopped line", () => {
  it("is offered while the stopped line is the newest", () => {
    expect(restartOffer([startCard(), note("stopped")], null)).toEqual({ shot: "Shot 3" });
  });

  it("goes once the person has said something since", () => {
    expect(restartOffer([startCard(), note("stopped"), user("never mind")], null)).toBeNull();
  });

  it("is not offered while a run is live, or when the run ended another way", () => {
    expect(restartOffer([startCard(), note("stopped")], run("waiting-human"))).toBeNull();
    expect(restartOffer([startCard(), note("cancelled")], null)).toBeNull();
    expect(restartOffer([startCard()], null)).toBeNull();
  });
});

describe("guidedNote and handlesOf", () => {
  it("builds a note the notes route accepts", () => {
    expect(guidedNote("advanced", "Prompt generated", ["IMG-3C4D"])).toEqual({
      kind: "guided", step: "advanced", playbook: "image-for-shot", label: "Prompt generated", handles: ["IMG-3C4D"],
    });
  });

  it("keeps at most ten handles", () => {
    const many = Array.from({ length: 12 }, (_, i) => `IMG-${String(i).padStart(4, "0")}`);
    expect(guidedNote("done", "Image generated", many).handles).toHaveLength(10);
  });

  it("names the nodes that are still on the canvas by handle", () => {
    const nodes = [{ id: "3c4d0000-0000", type: "image-gen" }, { id: "aaaa1111", type: "prompt" }];
    expect(handlesOf(["3c4d0000-0000", "gone", "aaaa1111"], nodes)).toEqual(["IMG-3C4D", "PRM-AAAA"]);
  });

  it("puts the run's shot first, so the line can name it", () => {
    const nodes = [{ id: "3c4d0000-0000", type: "image-gen" }];
    expect(runHandles(run("waiting-human"), ["3c4d0000-0000"], nodes)).toEqual(["SHOT-1A2B", "IMG-3C4D"]);
    expect(runHandles({ ...run("waiting-human"), slots: { refs: [] } }, [], nodes)).toEqual([]);
  });
});
