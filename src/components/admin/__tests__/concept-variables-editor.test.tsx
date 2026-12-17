import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { ConceptVariablesEditor } from "../templates/concept-variables-editor";
import { skinFields } from "@/lib/templates/__tests__/fixtures";

describe("ConceptVariablesEditor", () => {
  const html = renderToStaticMarkup(<ConceptVariablesEditor fields={skinFields} variables={[{ key: "who", example: "woman 18–30" }]} onChange={() => {}} />);
  it("lists every variable field, ticked or not, and never a fixed one", () => {
    expect(html).toContain("Who");
    expect(html).toContain("In this video: woman 18–30");
    expect(html).not.toContain("<input type=\"text\""); // the video's value is shown, never typed
    expect(html).toContain("Skin type");
    expect(html).not.toContain("claim"); // Can't claim is a fixed detail
    expect(html).toContain("1 of 5 used");
  });
  it("says what leaving a variable out means", () => {
    expect(html).toContain("One you leave unticked stays out of this concept&#x27;s ideas.");
    expect(html).toContain('aria-label="Use Skin type"');
  });
});
