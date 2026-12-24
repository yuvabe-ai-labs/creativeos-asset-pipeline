import { describe, it, expect, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { ProductDetailsEditor } from "../templates/product-details-editor";
import { skinFields } from "@/lib/templates/__tests__/fixtures";
import { byLabel, findAll, findOne } from "./element-tree";

const count = (html: string, text: string) => html.split(`>${text}<`).length - 1;

describe("ProductDetailsEditor", () => {
  it("shows each detail's tick with its words", () => {
    const html = renderToStaticMarkup(<ProductDetailsEditor fields={skinFields} onChange={() => {}} />);
    expect(count(html, "Changes between ideas")).toBe(3);
    expect(count(html, "Same in every idea")).toBe(5);
    expect(html.replace(/<[^>]*>/g, " ")).not.toMatch(/fixed|variable|field/i);
    expect(html).toContain("8 details · 3 change between ideas");
    expect(html).toContain("Tick the ones that should change between ideas: each idea takes one answer from each of them, and that is its angle.");
    for (const heading of ["Detail", "Hint for the app", "In ideas", "Add a detail"]) expect(html).toContain(heading);
    expect(html).not.toMatch(/aria-label="Move /);
  });

  it("ticking a detail reports changes: true, and unticking reports false", () => {
    const onChange = vi.fn();
    const tree = ProductDetailsEditor({ fields: skinFields, onChange });
    (findOne(tree, byLabel("Concern changes between ideas")).onCheckedChange as (on: boolean) => void)(false);
    const next = onChange.mock.calls[0][0];
    expect(next.find((f: { key: string }) => f.key === "concern").changes).toBe(false);
    expect(next.filter((f: { changes: boolean }) => f.changes)).toHaveLength(2);

    (findOne(tree, byLabel("Key ingredient changes between ideas")).onCheckedChange as (on: boolean) => void)(true);
    expect(onChange.mock.calls[1][0].find((f: { key: string }) => f.key === "key_ingredient").changes).toBe(true);
  });

  it("a ticked detail can't be removed, and says why", () => {
    const sentence = "Untick Who before removing it. Ideas are told apart by it.";
    const tree = ProductDetailsEditor({ fields: skinFields, onChange: () => {} });
    const remove = findOne(tree, byLabel(sentence));
    expect(remove.disabled).toBe(true);
    expect(findAll(tree, (p) => p.reason === sentence).length).toBeGreaterThan(0); // the tooltip's text
    expect(renderToStaticMarkup(<ProductDetailsEditor fields={skinFields} onChange={() => {}} />)).toContain(`aria-label="${sentence}"`);
    // an unticked detail removes normally
    const onChange = vi.fn();
    const open = findOne(ProductDetailsEditor({ fields: skinFields, onChange }), byLabel("Remove Where to buy"));
    expect(open.disabled).toBe(false);
    (open.onClick as () => void)();
    expect(onChange.mock.calls[0][0]).toHaveLength(7);
  });

  it("adds an unticked detail, and edits a name", () => {
    const onChange = vi.fn();
    const tree = ProductDetailsEditor({ fields: skinFields, onChange });
    (findOne(tree, (p) => p.label === "Add a detail").onClick as () => void)();
    expect(onChange.mock.calls[0][0].at(-1)).toEqual({ name: "", hint: "", changes: false, suggest: false });
    (findOne(tree, (p) => p.value === "Who" && p["aria-label"] === "Detail name").onChange as (e: unknown) => void)({ target: { value: "Whom" } });
    expect(onChange.mock.calls[1][0].find((f: { key: string }) => f.key === "who").name).toBe("Whom");
  });

  it("shows which details may be suggested when they are not found, and says what the tick is for", () => {
    const html = renderToStaticMarkup(<ProductDetailsEditor fields={skinFields} onChange={() => {}} />);
    expect(count(html, "Suggest when not found")).toBe(3);
    expect(count(html, "Only when found")).toBe(5);
    expect(html).toContain(">When not found<");
    expect(html).toContain("Tick Suggest when not found only for details that set a scene, such as who uses it or when: the app never suggests a fact.");
  });

  it("ticks Suggest when not found, changing nothing else", () => {
    const onChange = vi.fn();
    const tree = ProductDetailsEditor({ fields: skinFields, onChange });
    (findOne(tree, byLabel("Suggest Key ingredient when not found")).onCheckedChange as (on: boolean) => void)(true);
    const next = onChange.mock.calls[0][0];
    expect(next.find((f: { key: string }) => f.key === "key_ingredient")).toEqual({ ...skinFields.find((f) => f.key === "key_ingredient"), suggest: true });
    expect(next.filter((f: { key: string }) => f.key !== "key_ingredient")).toEqual(skinFields.filter((f) => f.key !== "key_ingredient"));
    (findOne(tree, byLabel("Suggest Who when not found")).onCheckedChange as (on: boolean) => void)(false);
    expect(onChange.mock.calls[1][0].find((f: { key: string }) => f.key === "who").suggest).toBe(false);
  });

  it("says why the last detail can't be removed", () => {
    const tree = ProductDetailsEditor({ fields: [skinFields[0]], onChange: () => {} });
    expect(findOne(tree, byLabel("Remove What it is")).disabled).toBe(true);
    expect(findAll(tree, (p) => p.reason === "A category needs at least one detail.").length).toBeGreaterThan(0);
  });
});
