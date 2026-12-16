import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { ConceptsSection } from "../templates/concepts-section";
import { skin, oneFixed, nightRoutine } from "@/lib/templates/__tests__/fixtures";

describe("ConceptsSection", () => {
  it("asks for the list first while the category has no variable", () => {
    const blank = renderToStaticMarkup(<ConceptsSection category={{ ...skin, fields: [oneFixed] }} concepts={[]} />);
    expect(blank).toContain("No concepts yet");
    expect(blank).toContain("Finish the list above first. Concepts use the variables in it.");
    expect(blank).not.toContain("Add a concept from a video");
  });
  it("offers a concept from a video once there is a variable", () => {
    const ready = renderToStaticMarkup(<ConceptsSection category={skin} concepts={[]} />);
    expect(ready).toContain("Add a concept from a video");
    expect(ready).toContain("Upload one video; the app drafts the concept for you to check.");
    expect(ready).toContain(`href="/admin/templates/${skin.id}/concepts/new"`);
  });
  it("lists the concepts with how many have a video", () => {
    const html = renderToStaticMarkup(<ConceptsSection category={skin} concepts={[nightRoutine, { ...nightRoutine, id: "x", name: "Mirror talk", clipUrl: "https://storage.example/templates/clips/x.mp4" }]} />);
    expect(html).toContain("2 concepts · 1 with a video");
    expect(html).toContain("Mirror talk");
  });
});
