import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { ScaffoldFieldsEditor } from "../templates/scaffold-fields-editor";

describe("ScaffoldFieldsEditor", () => {
  it("shows each field with its hint, its kind and its row actions", () => {
    const html = renderToStaticMarkup(<ScaffoldFieldsEditor fields={[{ key: "concern", name: "Concern", hint: "Each skin concern it answers", kind: "variable" }]} onChange={() => {}} />);
    expect(html).toContain('value="Concern"');
    expect(html).toContain('value="Each skin concern it answers"');
    expect(html).toContain("Variable");
    expect(html).toContain('aria-label="Move Concern up"');
    expect(html).toContain('aria-label="Remove Concern"');
    expect(html).toContain("Add a field");
    expect(html).toContain("1 field · 0 fixed, 1 variable");
    expect(html).toContain("Fixed = the same in every reel of the product.");
  });
  it("can't remove the last field: a category needs one", () => {
    const one = renderToStaticMarkup(<ScaffoldFieldsEditor fields={[{ name: "", hint: "", kind: "fixed" }]} onChange={() => {}} />);
    expect(one).toMatch(/<button[^>]*aria-label="Remove this field"[^>]*disabled/);
  });
});
