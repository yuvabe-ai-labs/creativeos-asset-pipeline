import { describe, expect, it } from "vitest";
import { closesNodeFocusSheet, dockOffset, takesInitialFocus } from "../node-focus-sheet";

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
  it("never Escape typed in the copilot dock", () => {
    expect(closesNodeFocusSheet("escape-key", press(el(true)))).toBe(false);
  });
  it("Escape inside the panel", () => {
    expect(closesNodeFocusSheet("escape-key", press(el(false)))).toBe(true);
  });
  it("the close button and code, wherever the event came from", () => {
    expect(closesNodeFocusSheet("close-press", press(el(true)))).toBe(true);
    expect(closesNodeFocusSheet("close-press", press(el(false)))).toBe(true);
    expect(closesNodeFocusSheet("imperative-action", undefined)).toBe(true);
    expect(closesNodeFocusSheet("none", undefined)).toBe(true);
  });
});

describe("whether a node's detail panel takes focus when it opens", () => {
  it("not while the person is in the copilot dock (it opened the node, or they clicked one mid-message)", () => {
    expect(takesInitialFocus(el(true) as unknown as Element)).toBe(false);
  });
  it("from anywhere else, as before", () => {
    expect(takesInitialFocus(el(false) as unknown as Element)).toBe(true);
    expect(takesInitialFocus(null)).toBe(true);
  });
});

describe("where a node's detail panel starts", () => {
  it("to the right of the open copilot, beating the bottom sheet's inset-x-0 (scoped to data-side)", () => {
    const { className, style } = dockOffset("29rem");
    expect(className).toBe("lg:data-[side=bottom]:left-[var(--dock)]");
    expect(style).toEqual({ "--dock": "29rem" });
  });
  it("to the right of the folded rail", () => {
    expect(dockOffset("3rem").style).toEqual({ "--dock": "3rem" });
  });
});
