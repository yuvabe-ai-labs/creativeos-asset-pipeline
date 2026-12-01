import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ThreadMessage } from "@/lib/journey/thread/schema";
import type { CanvasThread } from "@/services/canvas-copilot.service";
import { canvasOpening } from "@/lib/canvas-copilot/opening";
import { CanvasCopilot } from "../canvas-copilot";

// The panel's data comes from hooks that need the query client, the store and React Flow; this is
// about what the panel draws from them.
const thread: { data: CanvasThread | undefined } = { data: undefined };
const storeNodes: { nodes: unknown[] } = { nodes: [] };
const turnState = { busy: false };
const clearMutate = vi.fn();

vi.mock("@/hooks/queries/canvas-copilot", () => ({
  canvasCopilotKeys: { turn: (canvasId: string) => ["canvas-copilot", canvasId, "turn"] },
  useCanvasThread: () => ({ data: thread.data, isPending: !thread.data, isError: false, refetch: vi.fn() }),
  useUndoCanvasChange: () => ({ mutate: vi.fn(), isPending: false }),
  usePostGuidedNote: () => ({ mutate: vi.fn(), isPending: false }),
  useClearCanvasThread: () => ({ mutate: clearMutate, isPending: false }),
}));
vi.mock("../use-canvas-copilot-turn", () => ({
  useCanvasCopilotTurn: () => ({ send: vi.fn(), progress: { step: null, text: "" }, busy: turnState.busy }),
}));
vi.mock("../use-canvas-apply-deps", () => ({ useCanvasApplyDeps: () => ({}) }));
vi.mock("@/components/canvas/canvas-store-provider", () => ({
  useCanvasStoreApi: () => ({ getState: () => ({ nodes: storeNodes.nodes }) }),
  useCanvasStore: (select: (s: unknown) => unknown) => select({ nodes: storeNodes.nodes, focusedNodeId: null, openFocusViewIds: [] }),
}));
vi.mock("@/components/canvas/client-id-context", () => ({ useClientId: () => "c1" }));
vi.mock("@/hooks/queries/copilot-traces", () => ({ useTurnLines: () => ({ data: [] }) }));
vi.mock("../canvas-copilot-composer", () => ({ CanvasCopilotComposer: () => <textarea data-composer /> }));

const SHOT = "s1";
const shotNode = (action: string) => ({
  id: SHOT, type: "shot", position: { x: 0, y: 0 },
  data: { order: 3, script: { visual_script: { shots: [{ description: action }] } } },
});
const changed: ThreadMessage = {
  id: "m1", role: "assistant", content: "Made it more dramatic.", attachments: [], suggestions: [], createdAt: "2026-11-27T00:00:00Z",
  card: {
    kind: "canvas",
    instructions: [{ kind: "set_field", nodeId: SHOT, field: "shot.action", before: "She walks in", after: "She storms in" }],
    labels: { [SHOT]: "Shot 3" },
    results: [{ ok: true }],
    undone: [],
  },
};

const html = (canAsk: boolean, whyNot: string | null = null) =>
  renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <CanvasCopilot canvasId="cv1" clientSlug="acme" sessionId="sess" canAsk={canAsk} whyNot={whyNot} />
    </QueryClientProvider>,
  );

beforeEach(() => {
  thread.data = { messages: [], opening: canvasOpening({ id: "sc1", title: "Chai at dawn" }, "acme") };
  storeNodes.nodes = [];
  turnState.busy = false;
});

describe("the copilot docked on the canvas", () => {
  it("says why the person cannot ask, in place of the message box", () => {
    const out = html(false, "Anupama has this canvas open. You can ask the copilot once it's yours.");
    expect(out).toContain("Anupama has this canvas open. You can ask the copilot once it&#x27;s yours.");
    expect(out).not.toContain("<textarea");
  });

  // D580: Clear chat is a write, so only the session that holds the canvas is offered it.
  it("offers Clear chat only to the session that holds the canvas", () => {
    expect(html(true)).toContain('aria-label="Clear chat"');
    expect(html(false)).not.toContain('aria-label="Clear chat"');
  });

  it("disables Clear chat while a turn runs, so no reply lands in a cleared thread", () => {
    const button = (out: string) => out.match(/<button[^>]*aria-label="Clear chat"[^>]*>/)![0];
    // The attribute, not the `disabled:` utility classes on every button.
    expect(button(html(true))).not.toMatch(/\sdisabled=""/);
    turnState.busy = true;
    expect(button(html(true))).toMatch(/\sdisabled=""/);
  });

  it("has the message box for the session that holds the canvas", () => {
    expect(html(true)).toContain("<textarea");
  });

  it("opens an empty thread with what it can do, linking the script", () => {
    const out = html(true);
    expect(out).toMatch(/This canvas was made from <a[^>]*href="\/clients\/acme\/scripts\/sc1"[^>]*>“Chai at dawn”<\/a>/);
    expect(out).toContain("Ask me to change a shot");
  });

  it("draws the stored opening as the opening, and the first reply in a long thread as a reply", () => {
    const line = canvasOpening({ id: "sc1", title: "Chai at dawn" }, "acme");
    const stored: ThreadMessage = { id: "o1", role: "assistant", content: line, card: null, attachments: [], suggestions: [], createdAt: "", opening: true };
    thread.data = { messages: [stored], opening: null };
    const OPENING = "whitespace-pre-wrap px-0.5"; // CanvasOpening's own line
    expect(html(true)).toContain(OPENING);
    // Past 200 messages the opening is out of the window: the oldest reply is just a reply.
    const reply: ThreadMessage = { ...stored, id: "r1", content: line, opening: undefined };
    thread.data = { messages: [reply], opening: null };
    expect(html(true)).not.toContain(OPENING);
  });

  it("is docked full height, folds to the rail and is not drawn below lg", () => {
    const section = html(true).match(/<section[^>]*class="([^"]*)"/)![1].split(" ");
    expect(section).toEqual(expect.arrayContaining(["hidden", "lg:flex", "lg:top-0", "lg:h-full", "lg:w-[29rem]"]));
  });

  it("marks itself as the dock, so the canvas's keys (and React Flow's) leave it alone", () => {
    expect(html(true)).toMatch(/<div[^>]*data-copilot-dock="true"[^>]*class="nokey contents"/);
  });

  it("offers Undo on a change while the field still holds it", () => {
    thread.data = { messages: [changed], opening: null };
    storeNodes.nodes = [shotNode("She storms in")];
    const out = html(true);
    expect(out).toContain("Changed Shot 3&#x27;s action");
    expect(out).toMatch(/<button[^>]*>Undo<\/button>/);
  });

  it("says a change cannot be undone once the field has moved on", () => {
    thread.data = { messages: [changed], opening: null };
    storeNodes.nodes = [shotNode("Someone typed this")];
    expect(html(true)).toContain("Changed since; can&#x27;t undo");
  });

  it("offers to start a stopped run again while its stopped line is the newest", () => {
    const start: ThreadMessage = {
      ...changed, id: "m2", content: "",
      card: {
        kind: "canvas",
        instructions: [{ kind: "start_guided", playbook: "image-for-shot", slots: { shot: "SHOT-1A2B", refs: [] } }],
        labels: { "SHOT-1A2B": "Shot 3" }, results: [{ ok: true }], undone: [],
      },
    };
    const stopped: ThreadMessage = {
      ...changed, id: "m3", content: "Image for a shot stopped: Prompt generated",
      card: { kind: "guided", step: "stopped", playbook: "image-for-shot", label: "Prompt generated", handles: [] },
    };
    thread.data = { messages: [start, stopped], opening: null };
    expect(html(true)).toMatch(/<button[^>]*>Start it again<\/button>/);
    expect(html(false, "x")).not.toContain("Start it again");
    thread.data = { messages: [start], opening: null };
    expect(html(true)).not.toContain("Start it again");
  });

  it("is memoised, so a drag frame re-rendering the editor does not re-render the thread", () => {
    expect((CanvasCopilot as unknown as { $$typeof: symbol }).$$typeof).toBe(Symbol.for("react.memo"));
  });

  it("offers no Undo to a session that cannot change the canvas", () => {
    thread.data = { messages: [changed], opening: null };
    storeNodes.nodes = [shotNode("She storms in")];
    expect(html(false, "x")).not.toContain(">Undo<");
  });
});
