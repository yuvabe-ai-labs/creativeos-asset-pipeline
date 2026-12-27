import { describe, expect, it, vi } from "vitest";
import { isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("@/hooks/queries/ai-models", () => ({ useAiCatalog: () => ({ isPending: false, data: undefined }) }));
const can = vi.hoisted(() => ({ generate: true }));
vi.mock("@/components/permissions/use-can", () => ({ useCan: () => can.generate }));

// A direct call of AddShot (no browser here) reads its state from this list when it is set.
const forced = vi.hoisted(() => ({ states: null as unknown[] | null }));
vi.mock("react", async (original) => {
  const actual = await original<typeof import("react")>();
  return { ...actual, useState: (init: unknown) => (forced.states ? [forced.states.shift(), () => {}] : actual.useState(init)) };
});

import { TooltipProvider } from "@/components/ui/tooltip";
import { AddShot } from "../add-shot";
import { AddShotForm } from "../add-shot-form";

const text = (m: string) => m.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ");
const formProps = { note: "", perSketch: 12, mayGenerate: true, disabled: false, adding: false, onNote: () => {}, onSubmit: () => {} };
const form = (over: Partial<Parameters<typeof AddShotForm>[0]> = {}) =>
  renderToStaticMarkup(<TooltipProvider><AddShotForm {...formProps} {...over} /></TooltipProvider>);
const button = (m: string) => (m.match(/<button\b[^>]*>[\s\S]*?<\/button>/g) ?? []).find((b) => /Add shot|Writing the shot/.test(b)) ?? "";

function find(node: ReactNode, pick: (e: ReactElement<Record<string, unknown>>) => boolean): ReactElement<Record<string, unknown>> | null {
  if (!isValidElement<Record<string, unknown>>(node)) return null;
  if (pick(node)) return node;
  const kids = node.props.children as ReactNode;
  for (const k of Array.isArray(kids) ? kids : [kids]) {
    const hit = find(k, pick);
    if (hit) return hit;
  }
  return null;
}

describe("AddShot", () => {
  it("is a dashed chip reading Add a shot", () => {
    const markup = renderToStaticMarkup(<AddShot at={1} perSketch={12} mayGenerate disabled={false} adding={false} onAdd={() => {}} />);
    expect(text(markup)).toContain("Add a shot");
    expect(markup).toContain("border-dashed");
    expect(markup).toContain("border-primary/40");
  });
  it("is off while disabled", () => {
    const markup = renderToStaticMarkup(<AddShot at={1} perSketch={12} mayGenerate disabled adding={false} onAdd={() => {}} />);
    expect(markup).toMatch(/<button[^>]*disabled=""/);
  });
});

describe("AddShot pressed", () => {
  it("hands over its place, the note and a way to close the box", () => {
    const onAdd = vi.fn();
    forced.states = [true, "  the note "]; // open, note
    const tree = AddShot({ at: 3, perSketch: 12, mayGenerate: true, disabled: false, adding: false, onAdd });
    forced.states = null;
    const inner = find(tree, (e) => e.type === AddShotForm);
    (inner!.props.onSubmit as () => void)();
    expect(onAdd).toHaveBeenCalledWith(3, "the note", expect.any(Function));
  });
});

describe("AddShotForm", () => {
  it("asks what the shot is for, in a box that stops at the note limit", () => {
    const markup = form();
    expect(text(markup)).toContain("What is this shot for?");
    expect(markup).toMatch(/<textarea[^>]*maxLength="400"/i);
  });
  it("Add shot, with its cost, is off while the note is empty", () => {
    const markup = form({ note: "   " });
    expect(text(button(markup))).toMatch(/Add shot\s*·?\s*12\s*credits/);
    expect(button(markup)).toContain('disabled=""');
    expect(button(form({ note: "A close-up" }))).not.toContain('disabled=""');
  });
  it("is off while the price is not known, and while adding, where it says what it is doing", () => {
    expect(button(form({ note: "x", perSketch: null }))).toContain('disabled=""');
    const adding = form({ note: "x", adding: true });
    expect(text(adding)).toContain("Writing the shot…");
    expect(button(adding)).toContain('disabled=""');
  });
  it("is gated without Generate", () => {
    const markup = form({ note: "x", mayGenerate: false });
    expect(button(markup)).toContain('disabled=""');
    expect(text(markup)).toContain("Generating is turned off for you");
  });
  it("pressing it sends the form's submit once", () => {
    const onSubmit = vi.fn();
    const tree = AddShotForm({ ...formProps, note: "x", onSubmit });
    const press = find(tree, (e) => typeof e.props.onClick === "function");
    (press!.props.onClick as () => void)();
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });
});
