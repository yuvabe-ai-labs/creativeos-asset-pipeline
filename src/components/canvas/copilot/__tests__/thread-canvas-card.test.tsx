import { describe, it, expect, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { CanvasCard, UndoState } from "@/lib/canvas-copilot/instructions";
import { ThreadCanvasCard } from "../thread-canvas-card";

const SHOT = "shot-1";
const setField = { kind: "set_field" as const, nodeId: SHOT, field: "shot.action" as const, before: "She walks in", after: "She storms in" };
const card = (over: Partial<CanvasCard> = {}): CanvasCard => ({
  kind: "canvas",
  instructions: [setField],
  labels: { [SHOT]: "Shot 3" },
  results: [{ ok: true }],
  undone: [],
  ...over,
});
const html = (c: CanvasCard, state: UndoState = "available", busy = false) =>
  renderToStaticMarkup(<ThreadCanvasCard card={c} busy={busy} undo={() => state} onUndo={vi.fn()} />);

describe("a canvas card in the thread", () => {
  it("says what changed and offers Undo while the field still holds the copilot's text", () => {
    const out = html(card());
    expect(out).toContain("Changed Shot 3&#x27;s action");
    expect(out).toMatch(/<button[^>]*>Undo<\/button>/);
  });

  it("is not a claim before the canvas confirmed it, and offers no Undo", () => {
    const out = html(card({ results: null }), "none");
    expect(out).toContain("Not confirmed on the canvas");
    expect(out).not.toContain(">Undo<");
  });

  it("says what could not be done", () => {
    const out = html(card({ results: [{ ok: false, reason: "That node is no longer on the canvas." }] }), "none");
    expect(out).toContain("Couldn&#x27;t change Shot 3&#x27;s action: That node is no longer on the canvas.");
    expect(out).not.toContain(">Undo<");
  });

  it("says when the field has changed since, and when it was undone", () => {
    expect(html(card(), "changed-since")).toContain("Changed since; can&#x27;t undo");
    expect(html(card({ undone: [0] }), "undone")).toContain("Undone");
    expect(html(card(), "changed-since")).not.toContain(">Undo<");
  });

  it("holds Undo while something else is in flight", () => {
    // ` disabled=""`, not the `disabled:` in the button's classes.
    const undo = (out: string) => out.match(/<button[^>]*>Undo<\/button>/)![0];
    expect(undo(html(card(), "available", true))).toContain(' disabled=""');
    expect(undo(html(card(), "available", false))).not.toContain(' disabled=""');
  });

  it("has one line per instruction", () => {
    const out = html(card({
      instructions: [setField, { kind: "open_node", nodeId: SHOT }],
      results: [{ ok: true }, { ok: true }],
    }));
    expect(out).toContain("Opened Shot 3");
    expect(out.match(/<li/g)).toHaveLength(2);
  });
});
