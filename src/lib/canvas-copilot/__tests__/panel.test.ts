import { describe, expect, it } from "vitest";
import type { AppNode } from "@/lib/canvas-nodes";
import { ACQUIRING_LINE, askBlockedLine, canvasFileKind, checkCanvasImage, composerContext, dismissalAfter, isInsideCopilotDock, mentionBackspace, mentionOptions, mentionSpans, mentionQueryAt, mentionText, NOT_DISMISSED, UNREACHABLE_LINE, VIEW_ONLY_LINE } from "../panel";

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

describe("the @-mention picker's list", () => {
  const shot = (id: string, order: number | undefined, description: string) =>
    node(id, "shot", { order, script: { visual_script: { shots: [{ description }] } } });
  const nodes = [
    node("f1f1-file", "file", { filename: "Product shot 1.png" }),
    shot("bbbb-s2", 2, "A listing card floats in the void."),
    shot("aaaa-s1", 1, "The founder stands centred."),
    shot("cccc-s10", 10, "Logo on white."),
    shot("dddd-s0", undefined, "A shot with no number yet."),
  ];
  const ids = (query: string) => mentionOptions(nodes, query).map((o) => o.id);

  it("names a shot as its card does, beside its handle and what it shows", () => {
    expect(mentionOptions(nodes, "aaaa")).toEqual([
      { id: "aaaa-s1", handle: "SHOT-AAAA", label: "Shot 1", name: "The founder stands centred." },
    ]);
  });
  it("gives a node that is not a numbered shot no card name", () => {
    expect(mentionOptions(nodes, "f1f1")[0].label).toBeNull();
    expect(mentionOptions(nodes, "dddd")[0].label).toBeNull();
  });
  it("finds a shot by its card name, typed with or without the space, in any case", () => {
    expect(ids("shot 2")[0]).toBe("bbbb-s2");
    expect(ids("Shot2")[0]).toBe("bbbb-s2");
  });
  it("puts shots found by card name first, in shot order, before other matches", () => {
    expect(ids("shot 1")).toEqual(["aaaa-s1", "cccc-s10", "f1f1-file"]);
    expect(ids("1").slice(0, 2)).toEqual(["aaaa-s1", "cccc-s10"]);
  });
  it("lists shots in shot order before anything else when nothing is typed yet", () => {
    expect(ids("")).toEqual(["aaaa-s1", "bbbb-s2", "cccc-s10", "f1f1-file", "dddd-s0"]);
  });
  it("still finds a node by its handle or by what it shows", () => {
    expect(ids("listing")).toEqual(["bbbb-s2"]);
    expect(ids("file-f1")).toEqual(["f1f1-file"]);
  });
  it("lists every node that matches, with no limit (D646)", () => {
    const many = Array.from({ length: 12 }, (_, i) => shot(`${i}000-s`, i + 1, "x"));
    expect(mentionOptions(many, "")).toHaveLength(12);
  });
});

describe("the @-reference being typed", () => {
  it("is the word after the @ at the caret", () => {
    expect(mentionQueryAt("open @sho")).toEqual({ query: "sho", start: 5 });
    expect(mentionQueryAt("@")).toEqual({ query: "", start: 0 });
  });
  it("carries on through one space into a number, so '@shot 1' is one reference", () => {
    expect(mentionQueryAt("open @shot ")).toEqual({ query: "shot ", start: 5 });
    expect(mentionQueryAt("open @shot 12")).toEqual({ query: "shot 12", start: 5 });
  });
  it("ends at a space followed by a word", () => {
    expect(mentionQueryAt("open @shot and")).toBeNull();
    expect(mentionQueryAt("@SHOT-AAAA Shot 1 ")).toBeNull();
    expect(mentionQueryAt("no reference")).toBeNull();
  });
});

describe("what choosing a node writes into the message", () => {
  it("is the handle and the card name for a shot", () => {
    expect(mentionText({ id: "a", handle: "SHOT-AAAA", label: "Shot 1", name: "The founder stands centred." })).toBe("@SHOT-AAAA Shot 1 ");
  });
  it("is the handle and the plain name for anything else", () => {
    expect(mentionText({ id: "f", handle: "FILE-F1F1", label: null, name: "Product.png" })).toBe("@FILE-F1F1 Product.png ");
  });
});

describe("node references shown as badges (D645)", () => {
  const shot = node("1a2b0000-0000-4000-8000-000000000001", "shot", { order: 1 });
  const nodes = [shot];
  const ref = mentionText(mentionOptions(nodes, "shot 1")[0]);

  it("spans the handle and the name the picker wrote", () => {
    const text = `make ${ref}dynamic`;
    expect(mentionSpans(text, nodes)).toEqual([{ start: 5, end: 5 + ref.trimEnd().length }]);
  });

  it("keeps the handle a badge when the name after it was edited, and skips unknown handles and emails", () => {
    const handle = ref.split(" ")[0];
    expect(mentionSpans(`${handle} Shot`, nodes)).toEqual([{ start: 0, end: handle.length }]);
    expect(mentionSpans("@NOPE-0000 and a@b.co", nodes)).toEqual([]);
  });

  it("removes the whole reference on Backspace right after it, or after its space", () => {
    const text = `make ${ref}dynamic`;
    const spans = mentionSpans(text, nodes);
    const end = spans[0].end;
    expect(mentionBackspace(text, end + 1, spans)).toEqual({ text: "make dynamic", caret: 5 });
    expect(mentionBackspace(text, end, spans)).toEqual({ text: "make  dynamic", caret: 5 });
  });

  it("leaves Backspace alone anywhere else", () => {
    const text = `make ${ref}dynamic`;
    const spans = mentionSpans(text, nodes);
    expect(mentionBackspace(text, text.length, spans)).toBeNull();
    expect(mentionBackspace(text, 3, spans)).toBeNull();
  });
});
