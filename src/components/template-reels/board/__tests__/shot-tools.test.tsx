import { describe, expect, it, vi } from "vitest";
import { isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ShotTools } from "../shot-tools";

const base = { number: 2, first: false, last: false, onlyShot: false, disabled: false, onMove: () => {}, onRemove: () => {} };
const render = (over: Partial<Parameters<typeof ShotTools>[0]> = {}) => renderToStaticMarkup(<ShotTools {...base} {...over} />);
const buttonWith = (markup: string, label: string) => markup.match(new RegExp(`<button[^>]*aria-label="${label}"[^>]*>`))?.[0] ?? "";

/** Every element of a tree that carries an aria-label, so a press can be made without a browser. */
function labelled(node: ReactNode, out: Record<string, ReactElement<Record<string, unknown>>> = {}) {
  if (!isValidElement<Record<string, unknown>>(node)) return out;
  const label = node.props["aria-label"];
  if (typeof label === "string") out[label] = node;
  const kids = node.props.children as ReactNode;
  for (const k of Array.isArray(kids) ? kids : [kids]) labelled(k, out);
  return out;
}

describe("ShotTools", () => {
  it("has a move earlier, a move later and a remove, each named with the shot's number", () => {
    const markup = render();
    for (const l of ["Move shot 2 earlier", "Move shot 2 later", "Remove shot 2"]) expect(buttonWith(markup, l)).not.toBe("");
  });
  it("earlier is off on the first shot, later on the last, remove on the only shot", () => {
    expect(buttonWith(render({ first: true }), "Move shot 2 earlier")).toContain('disabled=""');
    expect(buttonWith(render({ first: true }), "Move shot 2 later")).not.toContain('disabled=""');
    expect(buttonWith(render({ last: true }), "Move shot 2 later")).toContain('disabled=""');
    expect(buttonWith(render({ onlyShot: true }), "Remove shot 2")).toContain('disabled=""');
    expect(buttonWith(render(), "Remove shot 2")).not.toContain('disabled=""');
  });
  it("removing follows its own rule when one is given: on a board that needs a fix only the bin is on", () => {
    const markup = render({ disabled: true, removeDisabled: false });
    for (const l of ["Move shot 2 earlier", "Move shot 2 later"]) expect(buttonWith(markup, l)).toContain('disabled=""');
    expect(buttonWith(markup, "Remove shot 2")).not.toContain('disabled=""');
  });
  it("all three are off while disabled", () => {
    const markup = render({ disabled: true });
    for (const l of ["Move shot 2 earlier", "Move shot 2 later", "Remove shot 2"]) expect(buttonWith(markup, l)).toContain('disabled=""');
  });
  it("a press moves or removes once, with no question first", () => {
    const onMove = vi.fn();
    const onRemove = vi.fn();
    const tree = labelled(ShotTools({ ...base, onMove, onRemove }));
    (tree["Move shot 2 earlier"].props.onClick as () => void)();
    (tree["Move shot 2 later"].props.onClick as () => void)();
    (tree["Remove shot 2"].props.onClick as () => void)();
    expect(onMove.mock.calls).toEqual([[-1], [1]]);
    expect(onRemove).toHaveBeenCalledTimes(1);
  });
  it("across a row of sketches the arrows point left and right", () => {
    expect(render({ across: true })).toContain("lucide-arrow-left");
    expect(render({ across: true })).toContain("lucide-arrow-right");
    expect(render()).toContain("lucide-arrow-up");
  });
});
