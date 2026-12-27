import { describe, expect, it, vi } from "vitest";
import { isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("@/hooks/queries/ai-models", () => ({ useAiCatalog: () => ({ isPending: false, data: undefined }) }));
const can = vi.hoisted(() => ({ generate: true }));
vi.mock("@/components/permissions/use-can", () => ({ useCan: () => can.generate }));

// There is no browser here: a state list, when set, is what every useState reads, in order.
const forced = vi.hoisted(() => ({ states: null as unknown[] | null }));
vi.mock("react", async (original) => {
  const actual = await original<typeof import("react")>();
  return { ...actual, useState: (init: unknown) => (forced.states?.length ? [forced.states.shift(), () => {}] : actual.useState(init)) };
});

import { TooltipProvider } from "@/components/ui/tooltip";
import { AddShot } from "../add-shot";
import { ShotSketch } from "../shot-sketch";

const text = (m: string) => m.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ");
const base = { at: 1, perSketch: 12, mayGenerate: true, disabled: false, adding: false, onAdd: () => {} };
/** `states` are AddShot's `open`, then the note of the sketch box inside it. */
function render(over: Partial<Parameters<typeof AddShot>[0]> = {}, states: unknown[] | null = null) {
  forced.states = states;
  const markup = renderToStaticMarkup(<TooltipProvider><AddShot {...base} {...over} /></TooltipProvider>);
  forced.states = null;
  return markup;
}
const button = (m: string, label: RegExp) => (m.match(/<button\b[^>]*>[\s\S]*?<\/button>/g) ?? []).find((b) => label.test(b)) ?? "";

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

describe("AddShot, closed", () => {
  it("is a dashed chip reading Add a shot", () => {
    const markup = render();
    expect(text(markup)).toContain("Add a shot");
    expect(markup).toContain("border-dashed");
    expect(markup).toContain("border-primary/40");
    expect(markup).not.toContain("<textarea");
  });
  it("is off while disabled", () => {
    expect(render({ disabled: true })).toMatch(/<button[^>]*disabled=""/);
  });
});

describe("AddShot, open", () => {
  it("is a shot's own row: the frame, the same note box and button as a redraw, and New shot beside it", () => {
    const markup = render({}, [true, "A close-up of the cap"]);
    expect(text(markup)).toContain("New shot");
    expect(markup).toMatch(/<textarea[^>]*placeholder="What is this shot for\?"/);
    expect(markup).toMatch(/<textarea[^>]*maxLength="400"/i);
    expect(text(button(markup, /Add shot/))).toMatch(/Add shot\s*·?\s*12\s*credits/);
    expect(button(markup, /Add shot/)).not.toContain('disabled=""');
    expect(markup).toContain("sm:grid-cols-[150px_minmax(0,1fr)]");
    expect(text(markup)).not.toContain("Redraw");
  });
  it("Add shot is off while the note is empty, and while the price is not known", () => {
    expect(button(render({}, [true, "   "]), /Add shot/)).toContain('disabled=""');
    expect(button(render({ perSketch: null }, [true, "x"]), /Add shot/)).toContain('disabled=""');
  });
  it("while the shot is written: skeletons for the frame and the words, no box, and the button says so", () => {
    const markup = render({ adding: true, disabled: true }, [true, "x"]);
    expect(text(markup)).toContain("Writing the shot…");
    expect(button(markup, /Writing the shot/)).toContain('disabled=""');
    expect(markup).not.toContain("<textarea");
    expect((markup.match(/data-slot="skeleton"/g) ?? []).length).toBeGreaterThan(3);
    expect(button(markup, /Cancel the new shot/) || markup.match(/<button[^>]*aria-label="Cancel the new shot"[^>]*>/)?.[0]).toContain('disabled=""');
  });
  it("in the row of sketches it is only the frame with its box and button", () => {
    const markup = render({ across: true }, [true, "x"]);
    expect(markup).toContain("<textarea");
    expect(markup).not.toContain("sm:grid-cols-[150px_minmax(0,1fr)]");
    expect(text(markup)).not.toContain("Say what this shot is for");
  });
  it("is gated without Generate", () => {
    can.generate = false;
    const markup = render({ mayGenerate: false }, [true, "x"]);
    can.generate = true;
    expect(button(markup, /Add shot/)).toContain('disabled=""');
  });
  it("pressing Add shot hands over its place, the note and a way to close the row", () => {
    const onAdd = vi.fn();
    forced.states = [true];
    const tree = AddShot({ ...base, at: 3, onAdd });
    forced.states = null;
    const sketch = find(tree, (e) => e.type === ShotSketch);
    expect(sketch!.props.adds).toBe(true);
    (sketch!.props.onRedraw as (note: string) => void)("the note");
    expect(onAdd).toHaveBeenCalledWith(3, "the note", expect.any(Function));
  });
});
