import { describe, it, expect, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { CategoryRulesEditor } from "../templates/category-rules-editor";
import { RULES_NOTE } from "@/lib/admin/templates-page";
import { skinRules } from "@/lib/templates/__tests__/fixtures";
import { byLabel, findOne } from "./element-tree";

const many = (n: number) => Array.from({ length: n }, (_, i) => `Rule ${i + 1}`);
const click = (props: Record<string, unknown>) => (props.onClick as () => void)();

describe("CategoryRulesEditor", () => {
  it("names the category and counts the rules", () => {
    const html = renderToStaticMarkup(<CategoryRulesEditor categoryName="Skin" rules={skinRules} onChange={() => {}} />);
    expect(html).toContain("Rules for every Skin reel");
    expect(html).toContain("5 rules");
    expect(html).toContain("Add a rule");
    expect(html.replace(/<[^>]*>/g, " ")).not.toMatch(/fixed|variable|field/i);
  });

  it("shows the note only past eight rules", () => {
    const at = (n: number) => renderToStaticMarkup(<CategoryRulesEditor categoryName="Skin" rules={many(n)} onChange={() => {}} />);
    expect(at(8)).not.toContain(RULES_NOTE);
    expect(at(9)).toContain(RULES_NOTE);
  });

  it("says so when there are no rules yet", () => {
    expect(renderToStaticMarkup(<CategoryRulesEditor categoryName="Skin" rules={[]} onChange={() => {}} />)).toContain("no rules yet");
  });

  it("adds, edits, moves and removes a rule", () => {
    const onChange = vi.fn();
    const tree = CategoryRulesEditor({ categoryName: "Skin", rules: ["a", "b", "c"], onChange });
    click(findOne(tree, (p) => p.label === "Add a rule"));
    expect(onChange).toHaveBeenLastCalledWith(["a", "b", "c", ""]);
    (findOne(tree, byLabel("Rule 2")).onChange as (e: unknown) => void)({ target: { value: "B!" } });
    expect(onChange).toHaveBeenLastCalledWith(["a", "B!", "c"]);
    click(findOne(tree, byLabel("Move rule 3 up")));
    expect(onChange).toHaveBeenLastCalledWith(["a", "c", "b"]);
    click(findOne(tree, byLabel("Move rule 1 down")));
    expect(onChange).toHaveBeenLastCalledWith(["b", "a", "c"]);
    click(findOne(tree, byLabel("Remove rule 1")));
    expect(onChange).toHaveBeenLastCalledWith(["b", "c"]);
    expect(findOne(tree, byLabel("Move rule 1 up")).disabled).toBe(true);
  });
});
