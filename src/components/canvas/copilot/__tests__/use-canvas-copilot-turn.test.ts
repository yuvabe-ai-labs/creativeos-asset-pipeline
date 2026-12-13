import { describe, expect, it, vi } from "vitest";
import type { CanvasInstruction, InstructionResult } from "@/lib/canvas-copilot/instructions";
import type { ThreadMessage } from "@/lib/journey/thread/schema";
import type { CanvasTurnEvent } from "@/lib/journey/thread/turn-events";
import { NO_PROGRESS } from "@/lib/journey/thread/turn-progress";

// The hook file imports the browser's services and the store; only its pure parts are tested here.
vi.mock("@/services/canvas-copilot.service", () => ({ canvasCopilotService: {} }));

import { canvasProgressAfter, cardToConfirm, carryOutTurn, consumeTurn, eventQueue, STOPPED_PARTWAY, turnFailure } from "../use-canvas-copilot-turn";

const openA: CanvasInstruction = { kind: "open_node", nodeId: "a" };
const openB: CanvasInstruction = { kind: "open_node", nodeId: "b" };
const OK: InstructionResult = { ok: true };

const message = (over: Partial<ThreadMessage>): ThreadMessage => ({
  id: "m1", role: "assistant", content: "Done.", card: null, attachments: [], suggestions: [], createdAt: "", ...over,
});
const card = (id: string, instructions: CanvasInstruction[]) =>
  message({ id, content: "", card: { kind: "canvas", instructions, labels: {}, results: null, undone: [] } });

async function* from(events: CanvasTurnEvent[], log?: string[]): AsyncGenerator<CanvasTurnEvent> {
  for (const event of events) {
    log?.push(`sent ${event.type}`);
    yield event;
  }
}
const tick = () => new Promise((resolve) => setTimeout(resolve, 1));

describe("consumeTurn", () => {
  it("applies two instructions in order, each finished, before the state resolves", async () => {
    const log: string[] = [];
    const messages = [message({})];
    const apply = vi.fn(async (i: CanvasInstruction) => {
      log.push(`apply ${i.kind === "open_node" ? i.nodeId : i.kind}`);
      await tick();
      log.push(`applied ${i.kind === "open_node" ? i.nodeId : i.kind}`);
      return OK;
    });
    const got = await consumeTurn(from([
      { type: "text", delta: "On it" },
      { type: "instruction", instruction: openA },
      { type: "instruction", instruction: openB },
      { type: "state", messages },
    ], log), apply);
    expect(got).toEqual({ messages, results: [OK, OK] });
    expect(log).toEqual([
      "sent text",
      "sent instruction", "apply a", "applied a",
      "sent instruction", "apply b", "applied b",
      "sent state",
    ]);
    expect(apply).toHaveBeenCalledTimes(2);
  });

  it("records an apply that failed, and goes on with the next", async () => {
    const apply = vi.fn(async (i: CanvasInstruction) => {
      if (i === openA) throw new Error("The node is gone.");
      return OK;
    });
    const got = await consumeTurn(from([
      { type: "instruction", instruction: openA },
      { type: "instruction", instruction: openB },
      { type: "state", messages: [] },
    ]), apply);
    expect(got.results).toEqual([{ ok: false, reason: "The node is gone." }, OK]);
  });

  it("throws the server's error, after applying what came before it", async () => {
    const apply = vi.fn(async () => OK);
    await expect(consumeTurn(from([
      { type: "instruction", instruction: openA },
      { type: "error", message: "The copilot could not answer." },
    ]), apply)).rejects.toThrow("The copilot could not answer.");
    expect(apply).toHaveBeenCalledTimes(1);
  });

  it("throws when the answer ends without the thread", async () => {
    await expect(consumeTurn(from([{ type: "text", delta: "Hm" }]), async () => OK)).rejects.toThrow("The copilot could not answer.");
  });
});

describe("eventQueue", () => {
  it("hands out what was pushed in order, waits for more, and ends", async () => {
    const queue = eventQueue<number>();
    queue.push(1);
    const seen: number[] = [];
    const reading = (async () => {
      for await (const n of queue.events) seen.push(n);
    })();
    await tick();
    queue.push(2);
    queue.push(3);
    queue.end();
    await reading;
    expect(seen).toEqual([1, 2, 3]);
  });

  it("hands out what came before a failure, then throws it", async () => {
    const queue = eventQueue<number>();
    queue.push(1);
    queue.fail(new Error("network"));
    const seen: number[] = [];
    await expect((async () => {
      for await (const n of queue.events) seen.push(n);
    })()).rejects.toThrow("network");
    expect(seen).toEqual([1]);
  });
});

describe("carryOutTurn", () => {
  it("saves first, applies each instruction exactly once, saves again, then confirms the turn's card", async () => {
    const log: string[] = [];
    const stored = [message({ id: "reply" }), card("card-1", [openA, openB])];
    const apply = vi.fn(async (i: CanvasInstruction) => {
      log.push(`apply ${i.kind === "open_node" ? i.nodeId : ""}`);
      await tick();
      return OK;
    });
    await carryOutTurn({
      flush: async () => void log.push("flush"),
      // The whole answer arrives in one burst, as a fast network delivers it.
      stream: async (onEvent) => {
        log.push("stream");
        onEvent({ type: "step", text: "Opening the shot…" });
        onEvent({ type: "instruction", instruction: openA });
        onEvent({ type: "instruction", instruction: openB });
        onEvent({ type: "state", messages: stored });
        return stored;
      },
      apply,
      land: (messages) => void log.push(`land ${messages.length}`),
      confirm: async (messageId, results) => void log.push(`confirm ${messageId} ${results.length}`),
    });
    expect(log).toEqual(["flush", "stream", "apply a", "apply b", "land 2", "flush", "confirm card-1 2"]);
    expect(apply).toHaveBeenCalledTimes(2);
  });

  it("confirms nothing when the turn changed nothing", async () => {
    const confirm = vi.fn(async () => {});
    const land = vi.fn();
    const flush = vi.fn(async () => {});
    await carryOutTurn({
      flush,
      stream: async (onEvent) => onEvent({ type: "state", messages: [message({})] }),
      apply: async () => OK,
      land,
      confirm,
    });
    expect(land).toHaveBeenCalledWith([message({})]);
    expect(confirm).not.toHaveBeenCalled();
  });

  it("confirms only the newest canvas card, and never one already confirmed", async () => {
    const confirmed = { ...card("old", [openA]), card: { kind: "canvas" as const, instructions: [openA], labels: {}, results: [OK], undone: [] } };
    const confirm = vi.fn(async () => {});
    await carryOutTurn({
      flush: async () => {},
      stream: async (onEvent) => {
        onEvent({ type: "instruction", instruction: openA });
        onEvent({ type: "state", messages: [card("older", [openA]), confirmed] });
      },
      apply: async () => OK,
      land: () => {},
      confirm,
    });
    // The newest canvas card is already confirmed: this turn's card is not in the thread.
    expect(confirm).not.toHaveBeenCalled();
  });

  it("never confirms another turn's card that landed after this turn's (review fix)", async () => {
    const other: CanvasInstruction = { kind: "open_node", nodeId: "z" };
    const confirm = vi.fn(async () => {});
    await carryOutTurn({
      flush: async () => {},
      stream: async (onEvent) => {
        onEvent({ type: "instruction", instruction: openA });
        onEvent({ type: "state", messages: [card("mine", [openA]), card("theirs", [other])] });
      },
      apply: async () => OK,
      land: () => {},
      confirm,
    });
    expect(confirm).not.toHaveBeenCalled();
  });

  it("passes each event on as it arrives, for the status line", async () => {
    const seen: string[] = [];
    await carryOutTurn({
      flush: async () => {},
      stream: async (onEvent) => {
        onEvent({ type: "text", delta: "Hi" });
        onEvent({ type: "state", messages: [] });
      },
      apply: async () => OK,
      onEvent: (event) => seen.push(event.type),
      land: () => {},
      confirm: async () => {},
    });
    expect(seen).toEqual(["text", "state"]);
  });

  it("fails without landing or confirming when the request is refused, and applies nothing twice", async () => {
    const apply = vi.fn(async () => OK);
    const land = vi.fn();
    const confirm = vi.fn(async () => {});
    await expect(carryOutTurn({
      flush: async () => {},
      stream: async (onEvent) => {
        onEvent({ type: "instruction", instruction: openA });
        throw new Error("Someone else is editing this canvas.");
      },
      apply,
      land,
      confirm,
    })).rejects.toThrow("Someone else is editing this canvas.");
    expect(apply).toHaveBeenCalledTimes(1);
    expect(land).not.toHaveBeenCalled();
    expect(confirm).not.toHaveBeenCalled();
  });
});

describe("canvasProgressAfter", () => {
  it("folds steps and words in, and clears once the thread has landed", () => {
    const stepped = canvasProgressAfter(NO_PROGRESS, { type: "step", text: "Opening the shot…" });
    expect(stepped).toEqual({ step: "Opening the shot…", text: "" });
    const written = canvasProgressAfter(stepped, { type: "text", delta: "Done" });
    expect(written).toEqual({ step: null, text: "Done" });
    expect(canvasProgressAfter(written, { type: "instruction", instruction: openA })).toBe(written);
    expect(canvasProgressAfter(written, { type: "reset" })).toEqual(NO_PROGRESS);
  });

  it("keeps the status line while queued instructions are still being applied after the thread arrived (R19-a)", () => {
    const stepped = canvasProgressAfter(NO_PROGRESS, { type: "step", text: "Reading the script…" });
    expect(canvasProgressAfter(stepped, { type: "state", messages: [] })).toBe(stepped);
    expect(canvasProgressAfter(stepped, { type: "error", message: "No." })).toBe(stepped);
  });
});

describe("cardToConfirm", () => {
  it("accepts the newest canvas card when it holds exactly this turn's instructions", () => {
    expect(cardToConfirm([message({ id: "reply" }), card("mine", [openA, openB])], [openA, openB])).toBe("mine");
  });

  it("refuses a newer card with as many instructions but different ones: another turn's card", () => {
    const other: CanvasInstruction = { kind: "open_node", nodeId: "z" };
    expect(cardToConfirm([card("mine", [openA]), card("theirs", [other])], [openA])).toBeNull();
  });

  it("matches whatever order the stored card's keys come back in", () => {
    const set: CanvasInstruction = { kind: "set_field", nodeId: "a", field: "prompt.text", before: "x", after: "y" };
    const stored = { after: "y", before: "x", field: "prompt.text", nodeId: "a", kind: "set_field" } as CanvasInstruction;
    expect(cardToConfirm([card("mine", [stored])], [set])).toBe("mine");
  });

  it("refuses a card already confirmed, and a thread with none", () => {
    const confirmed = { ...card("c", [openA]), card: { kind: "canvas" as const, instructions: [openA], labels: {}, results: [OK], undone: [] } };
    expect(cardToConfirm([confirmed], [openA])).toBeNull();
    expect(cardToConfirm([message({})], [openA])).toBeNull();
  });
});

describe("turnFailure", () => {
  it("never reads as nothing happened once the canvas was sent changes", () => {
    expect(turnFailure(new Error("The copilot could not answer."), 2).message).toBe(STOPPED_PARTWAY);
    expect(STOPPED_PARTWAY).toBe("The copilot stopped partway; the thread shows what reached the canvas.");
  });
  it("keeps the turn's own words when nothing reached the canvas", () => {
    expect(turnFailure(new Error("Keep a script file under 30,000 characters."), 0).message).toBe("Keep a script file under 30,000 characters.");
    expect(turnFailure("boom", 0).message).toBe("The copilot could not answer.");
  });
});
