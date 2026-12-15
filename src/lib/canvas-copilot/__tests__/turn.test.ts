import { describe, expect, it, vi } from "vitest";
import { messageText, type AgentMessage, type AgentModel } from "@/lib/journey/agent";

const imagesOf = (m: AgentMessage) => (m.role === "tool" ? undefined : m.images);
import { VIRTUAL_OPENING_ID, type ThreadMessage } from "@/lib/journey/thread/schema";
import { CANVAS_CONVERSATION_WINDOW } from "../constants";
import { nodeLabels } from "../context";
import { CLAIMED_NOT_SENT, claimsSent, modelHistory, NOTHING_CHANGED_REPLY, NOTHING_SENT, runCanvasTurn } from "../turn";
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
    expect(imagesOf(last)).toEqual([picture.url]);
    expect(messageText(last)).toContain(PICTURE);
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
    // D610: the card reaches the model as the tool call it was, never as the copilot's own words.
    expect(seen[0].messages.map(messageText)).toEqual(["message 0", `open_node({"node":"${PROMPT}"}) → Sent to the canvas. Opened Hero.`, "hi"]);
    expect(seen[0].messages[1].role).toBe("tool");
    expect(imagesOf(seen[0].messages[2])).toBeUndefined();
  });

  // D643: the selection rides on the message it was sent with, so a history about another shot
  // cannot outweigh it (manual QA, 2026-12-14).
  it("puts what the person is pointing at on their message, for the model only", async () => {
    const snap = snapOf([row(PROMPT, "prompt", {}, "a")]);
    const { model, seen } = scripted([{ text: "Which one?", calls: [] }]);
    await runCanvasTurn({
      context: "", history: [msg(0)], text: "make it long", images: [], pointing: "(From the canvas, not the person.) Selected: Shot 2",
      deps: { snap, labels: {}, images: [], scriptFile: null, messageText: "make it long", shownIds: [], newId: () => "x" },
      model,
    });
    expect(messageText(seen[0].messages[1])).toBe("make it long\n(From the canvas, not the person.) Selected: Shot 2");
  });
});

// D608: the model reads its earlier replies next to what actually happened, so a reply that claimed a
// change the canvas never got cannot mislead it (manual QA, 2026-11-30).
describe("modelHistory", () => {
  let n = 0;
  const base = (over: Partial<ThreadMessage>): ThreadMessage =>
    ({ id: `h${n++}`, role: "assistant", content: "", card: null, attachments: [], suggestions: [], createdAt: "", ...over });
  const user = (content: string) => base({ role: "user", content });
  const reply = (content: string) => base({ content });
  const canvasCard = () => base({ card: { kind: "canvas", instructions: [{ kind: "open_node", nodeId: PROMPT }], labels: { [PROMPT]: "Hero" }, results: [{ ok: true }], undone: [] } });
  const guided = () => base({ content: "Prompt generated", card: { kind: "guided", step: "advanced", playbook: "image-for-shot", label: "Prompt generated", handles: ["SHOT-08F1"] } });

  it("tells the model a reply sent nothing when no change card follows it", () => {
    const h = [user("rewrite shot 1"), reply("I've sent Shot 1's action."), user("shorter")];
    expect(modelHistory(h, 12).map(messageText)).toEqual(["rewrite shot 1", `I've sent Shot 1's action.\n${NOTHING_SENT}`, "shorter"]);
  });

  it("leaves alone a reply its change card follows, the opening, a guided note and the person's words", () => {
    const h = [base({ content: "Hi, I'm the copilot.", opening: true }), user("rewrite shot 1"), reply("Sent."), canvasCard(), guided()];
    expect(modelHistory(h, 12).map(messageText).join("|")).not.toContain(NOTHING_SENT);
    expect(messageText(modelHistory([base({ id: VIRTUAL_OPENING_ID, content: "Hi." })], 12)[0])).toBe("Hi.");
  });

  it("finds a reply's card even when the window starts at the reply", () => {
    const h = [user("a"), reply("Sent."), canvasCard()];
    expect(modelHistory(h, 2).map(messageText).at(-1)).toBe("Sent.");
  });

  // D610: a past change is replayed as the call that made it, before the reply that came with it.
  const SHOT_ID = "s1";
  const changeCard = (over: Partial<Extract<NonNullable<ThreadMessage["card"]>, { kind: "canvas" }>> = {}) => base({ id: "c1", card: {
    kind: "canvas", instructions: [{ kind: "set_field", nodeId: SHOT_ID, field: "shot.action", before: "a", after: "She pours the chai" }],
    labels: { [SHOT_ID]: "Shot 1" }, results: [{ ok: true }], undone: [], ...over,
  } });

  it("replays a change card as the tool call it was, before its reply, and never as the copilot's words", () => {
    const out = modelHistory([user("rewrite shot 1"), reply("I've sent it."), changeCard()], 12);
    expect(out).toEqual([
      { role: "user", content: "rewrite shot 1" },
      { role: "tool", id: "hist-c1-0", name: "set_shot_action", // The node by its id: the one form every tool resolves (a card's label is a display name).
      args: { node: SHOT_ID, text: "She pours the chai" }, output: "Sent to the canvas. Changed Shot 1's action." },
      { role: "assistant", content: "I've sent it." },
    ]);
  });

  it("says what the canvas reported: a failure, an unconfirmed change, an undo", () => {
    const output = (card: ThreadMessage) => messageText(modelHistory([card], 12)[0]).split(" → ")[1];
    expect(output(changeCard({ results: [{ ok: false, reason: "The node is gone." }] }))).toBe("Sent to the canvas. Couldn't change Shot 1's action: The node is gone.");
    expect(output(changeCard({ results: null }))).toBe("Sent to the canvas. Not confirmed on the canvas: change Shot 1's action.");
    expect(output(changeCard({ undone: [0] }))).toBe("Sent to the canvas. Changed Shot 1's action. The person undid it later.");
  });

  it("still replays a card whose reply is just before the window", () => {
    const out = modelHistory([user("a"), reply("Sent."), changeCard(), user("b")], 2);
    expect(out.map((m) => m.role)).toEqual(["tool", "user"]);
  });

  it("keeps the window to the last messages and drops ones with no words", () => {
    const h = [user("old"), reply("Hello."), base({ content: "" }), user("new")];
    expect(modelHistory(h, 3).map(messageText)).toEqual([`Hello.\n${NOTHING_SENT}`, "new"]);
  });
});

// D611: nothing forces the model to call a tool, so a reply that says it sent a change when no tool
// was called is sent back once, before the person sees it.
describe("the claim check", () => {
  const snap = () => snapOf([row(PROMPT, "prompt", {}, "Morning light")]);
  const run = (model: AgentModel, on: Parameters<typeof runCanvasTurn>[0]["on"] = {}, trace?: Parameters<typeof runCanvasTurn>[0]["trace"]) => {
    const s = snap();
    return runCanvasTurn({
      context: "", history: [], text: "warmer light", images: [],
      deps: { snap: s, labels: nodeLabels(s), images: [], scriptFile: null, messageText: "warmer light", shownIds: [PROMPT], newId: () => "x" },
      model, on, trace,
    });
  };

  it("knows a claim from an offer", () => {
    for (const yes of ["I've sent Shot 1's action with a 50mm lens added to the canvas.", "I have sent it.", "I just sent the new prompt.", "Shot 1's action was sent to the canvas."]) expect(claimsSent(yes), yes).toBe(true);
    for (const no of [
      "Want me to send it to the canvas?", "I can send that if you like.", "Nothing was changed.", "A 50mm lens gives a natural field of view.",
      // Honest replies that mention sending (review fix): a refusal explained, an offer, a condition, D608's own note.
      "That shot is too long for me to see whole, so nothing was sent to the canvas. Open it and ask again.",
      "I haven't sent anything to the canvas yet. Want me to?", "I have not sent it.", "No change was sent to the canvas in this turn.",
      "Once it is sent to the canvas you can press Generate.", "It wasn't sent to the canvas.",
    ]) expect(claimsSent(no), no).toBe(false);
  });

  it("sends a false claim back once, and the change the model then makes is sent like any other", async () => {
    const { model, seen } = scripted([
      { text: "I've sent the prompt with warmer light to the canvas.", calls: [] },
      { text: "", calls: [{ id: "c1", name: "set_prompt", args: { node: PROMPT, text: "Golden hour" } }] },
      { text: "I've sent the warmer prompt to the canvas.", calls: [] },
    ]);
    const reset = vi.fn();
    const choice = vi.fn();
    const result = await run(model, { reset }, { sent: vi.fn(), round: vi.fn(), choice, refused: vi.fn() });
    expect(result.instructions).toEqual([{ kind: "set_field", nodeId: PROMPT, field: "prompt.text", before: "Morning light", after: "Golden hour" }]);
    expect(result.reply).toBe("I've sent the warmer prompt to the canvas.");
    expect(reset).toHaveBeenCalledTimes(1);
    expect(seen[1].messages.slice(-2)).toEqual([
      { role: "assistant", content: "I've sent the prompt with warmer light to the canvas." },
      { role: "user", content: CLAIMED_NOT_SENT },
    ]);
    expect(choice).toHaveBeenCalledWith(expect.objectContaining({ tool: "claim_check" }));
  });

  it("says plainly that nothing changed when the model claims twice", async () => {
    const { model, seen } = scripted([{ text: "I've sent it to the canvas.", calls: [] }]);
    const result = await run(model);
    expect(seen).toHaveLength(2);
    expect(result.reply).toBe(NOTHING_CHANGED_REPLY);
    expect(result.instructions).toEqual([]);
  });

  it("leaves an honest reply alone, and a claim that a tool call backs", async () => {
    const honest = scripted([{ text: "Want me to send a warmer version to the canvas?", calls: [] }]);
    expect((await run(honest.model)).reply).toBe("Want me to send a warmer version to the canvas?");
    expect(honest.seen).toHaveLength(1);
    const backed = scripted([
      { text: "", calls: [{ id: "c1", name: "set_prompt", args: { node: PROMPT, text: "Golden hour" } }] },
      { text: "I've sent the warmer prompt to the canvas.", calls: [] },
    ]);
    await run(backed.model);
    expect(backed.seen).toHaveLength(2);
  });
});
