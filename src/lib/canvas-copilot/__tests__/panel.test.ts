import { describe, expect, it } from "vitest";
import type { AppNode } from "@/lib/canvas-nodes";
import { ACQUIRING_LINE, askBlockedLine, canvasFileKind, checkCanvasImage, composerContext, dismissalAfter, isInsideCopilotDock, NOT_DISMISSED, UNREACHABLE_LINE, VIEW_ONLY_LINE } from "../panel";

const node = (id: string, type: string, data: Record<string, unknown> = {}, selected = false) =>
  ({ id, type, position: { x: 0, y: 0 }, data, selected }) as unknown as AppNode;

describe("why a person cannot ask", () => {
  const can = { generate: true, canEdit: true, viewOnly: false, heldByName: null, lock: "editor" as const };
  it("is nothing for the session that holds the canvas, with Generate", () => {
    expect(askBlockedLine(can)).toBeNull();
  });
  it("says reading is fine but asking needs edit access, without Generate", () => {
    expect(askBlockedLine({ ...can, generate: false, canEdit: false, viewOnly: true })).toBe(VIEW_ONLY_LINE);
    expect(VIEW_ONLY_LINE).toBe("You can read this conversation. Asking the copilot needs edit access to this client.");
  });
  it("names who has the canvas open", () => {
    expect(askBlockedLine({ ...can, canEdit: false, lock: "viewer", heldByName: "Anupama" })).toBe(
      "Anupama has this canvas open. You can ask the copilot once it's yours.",
    );
  });
  it("still says why when the holder has no name", () => {
    expect(askBlockedLine({ ...can, canEdit: false, lock: "viewer" })).toBe("Someone else has this canvas open. You can ask the copilot once it's yours.");
  });
  it("never says someone else has the canvas while it is still being opened", () => {
    expect(askBlockedLine({ ...can, canEdit: false, lock: "acquiring" })).toBe(ACQUIRING_LINE);
    expect(ACQUIRING_LINE).toBe("Getting the canvas ready…");
  });
  it("says the canvas could not be opened when the lock call got no answer", () => {
    expect(askBlockedLine({ ...can, canEdit: false, lock: "unreachable" })).toBe(UNREACHABLE_LINE);
    expect(UNREACHABLE_LINE).toBe("Couldn't open the canvas for editing. Reload to try again.");
  });
  it("tells a person without edit access they can read, whatever the lock is doing", () => {
    // Without the permission no lock is asked for, so the lock never leaves "acquiring".
    expect(askBlockedLine({ ...can, generate: false, canEdit: false, viewOnly: true, lock: "acquiring" })).toBe(VIEW_ONLY_LINE);
  });
});

describe("what the message box says the message is about", () => {
  const shot = node("s1", "shot", { order: 3 }, true);
  const prompt = node("p1", "prompt", { title: "Kitchen" }, true);
  const base = { nodes: [shot, prompt], edges: [{ source: "s1", target: "p1" }], focusedNodeId: null, openFocusViewIds: [] as string[] };

  it("is the open node alone while one is open", () => {
    expect(composerContext({ ...base, openFocusViewIds: ["s1"] })).toEqual({ openNodeId: "s1", nodes: [{ id: "s1", label: "Shot 3", handle: "SHOT-S1" }] });
    expect(composerContext({ ...base, focusedNodeId: "p1" }).openNodeId).toBe("p1");
  });
  it("is the selected nodes when none is open", () => {
    expect(composerContext(base)).toEqual({
      openNodeId: null,
      nodes: [{ id: "s1", label: "Shot 3", handle: "SHOT-S1" }, { id: "p1", label: "Shot 3 · Prompt", handle: "PRM-P1" }],
    });
  });
  it("ignores an open id that is not on the canvas", () => {
    expect(composerContext({ ...base, openFocusViewIds: ["gone"] }).openNodeId).toBeNull();
  });
});

// The × on a chip leaves the node off while it stays in front of the person, and no longer: closing
// its panel (or changing the selection, or clearing the chat) brings the chip back next time.
describe("taking the context chip off", () => {
  const off = { seen: "s1|s1", off: true };
  it("holds while the same node stays open", () => {
    expect(dismissalAfter(off, "s1|s1")).toBe(off);
  });
  it("is forgotten once the panel closes, so reopening the node shows its chip again", () => {
    const closed = dismissalAfter(off, "|");
    expect(closed).toEqual({ seen: "|", off: false });
    expect(dismissalAfter(closed, "s1|s1").off).toBe(false);
  });
  it("is forgotten when another node comes in front", () => {
    expect(dismissalAfter(off, "p1|p1").off).toBe(false);
  });
  it("starts with the chip on", () => {
    expect(dismissalAfter(NOT_DISMISSED, "s1|s1").off).toBe(false);
  });
});

describe("files attached on the canvas", () => {
  it("are pictures a File node takes, or a script as text", () => {
    expect(canvasFileKind("a.PNG")).toBe("image");
    expect(canvasFileKind("a.webp")).toBe("image");
    expect(canvasFileKind("reel.md")).toBe("script");
    expect(canvasFileKind("reel.txt")).toBe("script");
    expect(canvasFileKind("deck.pdf")).toBeNull();
  });
  it("refuse a picture over the File node's limit, or not a picture", () => {
    expect(checkCanvasImage({ name: "a.png", size: 1000 })).toBeNull();
    expect(checkCanvasImage({ name: "a.png", size: 50 * 1024 * 1024 })).toMatch(/over the 10.0 MB limit/);
    expect(checkCanvasImage({ name: "a.gif", size: 10 })).toMatch(/not supported/);
  });
});

describe("a key pressed in the docked copilot", () => {
  // No DOM here: an element is anything with `closest`.
  const el = (inDock: boolean) => ({ closest: (sel: string) => (sel === "[data-copilot-dock]" && inDock ? {} : null) }) as unknown as EventTarget;
  it("is the copilot's, not the canvas's", () => {
    expect(isInsideCopilotDock(el(true))).toBe(true);
  });
  it("is the canvas's anywhere else", () => {
    expect(isInsideCopilotDock(el(false))).toBe(false);
    expect(isInsideCopilotDock(null)).toBe(false);
    expect(isInsideCopilotDock({} as EventTarget)).toBe(false); // the window or the document
  });
});
