import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { ConceptsSection } from "../templates/concepts-section";
import { skin, nightRoutine } from "@/lib/templates/__tests__/fixtures";

describe("ConceptsSection", () => {
  it("always offers Add a concept, and says where concepts come from when there are none", () => {
    const html = renderToStaticMarkup(<ConceptsSection category={skin} concepts={[]} />);
    expect(html).toContain("No concepts yet. Each one is added from a video.");
    expect(html).toContain("Add a concept from a video");
    expect(html).toContain("Upload a video or paste a Pinterest or Instagram link; the app drafts the concept for you to check.");
    expect(html).toContain(`href="/admin/templates/${skin.id}/concepts/new"`);
  });
  it("lists the concepts with how many have a video, beside the add tile", () => {
    const html = renderToStaticMarkup(<ConceptsSection category={skin} concepts={[nightRoutine, { ...nightRoutine, id: "x", name: "Mirror talk", clipUrl: "https://storage.example/templates/clips/x.mp4" }]} />);
    expect(html).toContain("2 concepts, each from a video");
    expect(html).toContain("Mirror talk");
    expect(html).toContain("Add a concept from a video");
    expect(html).not.toContain("No concepts yet");
  });
});
