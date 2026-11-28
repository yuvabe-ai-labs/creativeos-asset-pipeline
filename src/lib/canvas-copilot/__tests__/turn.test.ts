import { describe, expect, it, vi } from "vitest";
import type { AgentModel } from "@/lib/journey/agent";
import type { ThreadMessage } from "@/lib/journey/thread/schema";
import { CANVAS_CONVERSATION_WINDOW } from "../constants";
import { nodeLabels } from "../context";
import { runCanvasTurn } from "../turn";
import { PICTURE, PROMPT, row, snapOf } from "./fixtures";

type ModelInput = Parameters<AgentModel>[0];
type ModelOutput = Awaited<ReturnType<AgentModel>>;

function scripted(responses: ModelOutput[]) {
  const seen: ModelInput[] = [];
  const model: AgentModel = async (input) => {
    seen.push({ ...input, messages: [...input.messages], rounds: [...input.rounds] });
    return responses[Math.min(seen.length - 1, responses.length - 1)];
  };
  return { model, seen };
}

const picture = { kind: "image" as const, id: PICTURE, name: "cup.png", url: "https://storage.googleapis.com/b/clients/c1/canvases/cv1/copilot/cup.png" };
const msg = (i: number): ThreadMessage => ({ id: `m${i}`, role: i % 2 ? "assistant" : "user", content: `message ${i}`, card: null, attachments: [], suggestions: [], createdAt: "" });

describe("runCanvasTurn", () => {
  it("collects the set_field a tool emitted, with before from the saved canvas", async () => {
    const snap = snapOf([row(PROMPT, "prompt", {}, "Morning light")]);
    const { model, seen } = scripted([
      { text: "", calls: [{ id: "c1", name: "set_prompt", args: { node: PROMPT, text: "Golden hour" } }] },
      { text: "Changed the prompt to golden hour.", calls: [] },
    ]);
    const instruction = vi.fn();
    const history = Array.from({ length: CANVAS_CONVERSATION_WINDOW + 3 }, (_, i) => msg(i));
    const result = await runCanvasTurn({
      context: "<canvas>…</canvas>", history, text: "warmer, please", images: [picture],
      deps: { snap, labels: nodeLabels(snap), images: [picture], scriptFile: null, messageText: "warmer, please", shownIds: [PROMPT], newId: () => crypto.randomUUID() },
      model, on: { instruction },
    });

    expect(result.instructions).toEqual([{ kind: "set_field", nodeId: PROMPT, field: "prompt.text", before: "Morning light", after: "Golden hour" }]);
    expect(result.reply).toBe("Changed the prompt to golden hour.");
    expect(instruction).toHaveBeenCalledTimes(1);

    const messages = seen[0].messages;
    // The window, then the person's message carrying the picture.
    expect(messages).toHaveLength(CANVAS_CONVERSATION_WINDOW + 1);
    const last = messages[messages.length - 1];
    expect(last.role).toBe("user");
    expect(last.images).toEqual([picture.url]);
    expect(last.content).toContain(PICTURE);
    expect(seen[0].system).toContain("<canvas>…</canvas>");
  });

  it("gives the model a canvas card's lines, not an empty message", async () => {
    const snap = snapOf([row(PROMPT, "prompt", {}, "a")]);
    const { model, seen } = scripted([{ text: "Hi.", calls: [] }]);
    const card: ThreadMessage = {
      ...msg(1), content: "",
      card: { kind: "canvas", instructions: [{ kind: "open_node", nodeId: PROMPT }], labels: { [PROMPT]: "Hero" }, results: [{ ok: true }], undone: [] },
    };
    await runCanvasTurn({
      context: "", history: [msg(0), card], text: "hi", images: [],
      deps: { snap, labels: {}, images: [], scriptFile: null, messageText: "hi", shownIds: [], newId: () => "x" },
      model,
    });
    expect(seen[0].messages.map((m) => m.content)).toEqual(["message 0", "Opened Hero", "hi"]);
    expect(seen[0].messages[2].images).toBeUndefined();
  });
});
