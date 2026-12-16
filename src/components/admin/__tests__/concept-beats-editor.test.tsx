import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { ConceptBeatsEditor } from "../templates/concept-beats-editor";
import { skinFields } from "@/lib/templates/__tests__/fixtures";

describe("ConceptBeatsEditor", () => {
  it("shows each beat's start, label, shot and the used variables it can draw on", () => {
    const beats = renderToStaticMarkup(<ConceptBeatsEditor beats={[{ label: "HOOK", shot: "At the mirror", at: 0, variables: ["who"] }]} used={["who", "concern"]} fields={skinFields} onChange={() => {}} />);
    expect(beats).toContain("HOOK"); // the label is a Select, so assert its text, not an input value
    expect(beats).toContain('aria-label="Label of beat 1"');
    expect(beats).toContain('value="At the mirror"');
    expect(beats).toContain('aria-label="HOOK draws on Who"');
    expect(beats).toContain('aria-label="HOOK draws on Concern"');
    expect(beats).not.toContain("Skin type");
    expect(beats).toContain("Add a beat");
  });
  it("says a beat that draws on nothing is the same in every reel, and stops at 12 beats", () => {
    const beat = { label: "STORY" as const, shot: "Product hero", at: null, variables: [] };
    const html = renderToStaticMarkup(<ConceptBeatsEditor beats={Array.from({ length: 12 }, () => beat)} used={[]} fields={skinFields} onChange={() => {}} />);
    expect(html).toContain("Same in every reel");
    expect(html).toMatch(/<button[^>]*disabled[^>]*>[^<]*(<svg.*?<\/svg>)?\s*Add a beat/s);
  });
});
