import { describe, expect, it } from "vitest";
import { closesNodeFocusSheet, dockOffset } from "../node-focus-sheet";

// A node's detail panel sits beside the docked copilot: modal to the canvas, not to the copilot
// (spec §6.1, §6.6). The Portal can't render in the node test env, so the parts are pure (R7).

/** A plain stand-in for a DOM element: `closest` is all isInsideCopilotDock reads. */
const el = (inDock: boolean) =>
  ({ closest: (sel: string) => (sel === "[data-copilot-dock]" && inDock ? {} : null) }) as unknown as EventTarget;
const press = (target: EventTarget) => ({ target }) as unknown as Event;
const focusMove = (relatedTarget: EventTarget | null) => ({ target: el(false), relatedTarget }) as unknown as Event;

describe("what closes a node's detail panel", () => {
  it("never a press inside the copilot dock", () => {
    expect(closesNodeFocusSheet("outside-press", press(el(true)))).toBe(false);
  });
  it("a press anywhere else outside it (the dimmed canvas)", () => {
    expect(closesNodeFocusSheet("outside-press", press(el(false)))).toBe(true);
  });
  it("never focus moving into the copilot dock", () => {
    expect(closesNodeFocusSheet("focus-out", focusMove(el(true)))).toBe(false);
  });
  it("focus leaving for anywhere else", () => {
    expect(closesNodeFocusSheet("focus-out", focusMove(el(false)))).toBe(true);
    expect(closesNodeFocusSheet("focus-out", focusMove(null))).toBe(true);
  });
  it("Escape, the close button and code, wherever the event came from", () => {
    expect(closesNodeFocusSheet("escape-key", press(el(true)))).toBe(true);
    expect(closesNodeFocusSheet("close-press", press(el(false)))).toBe(true);
    expect(closesNodeFocusSheet("imperative-action", undefined)).toBe(true);
    expect(closesNodeFocusSheet("none", undefined)).toBe(true);
  });
});

describe("where a node's detail panel starts", () => {
  it("to the right of the open copilot", () => {
    const { className, style } = dockOffset("29rem");
    expect(className).toContain("lg:left-[var(--dock)]");
    expect(style).toEqual({ "--dock": "29rem" });
  });
  it("to the right of the folded rail", () => {
    expect(dockOffset("3rem").style).toEqual({ "--dock": "3rem" });
  });
  it("beats the bottom sheet's own inset-x-0, which is scoped to data-side", () => {
    expect(dockOffset("29rem").className).toContain("lg:data-[side=bottom]:left-[var(--dock)]");
  });
});
