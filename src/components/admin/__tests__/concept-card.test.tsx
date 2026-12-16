import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { ConceptCard } from "../templates/concept-card";
import { nightRoutine, skinFields } from "@/lib/templates/__tests__/fixtures";

describe("ConceptCard", () => {
  it("sums the concept up and links to its page, with its idea where the video will be", () => {
    const card = renderToStaticMarkup(<ConceptCard concept={{ ...nightRoutine, clipUrl: null }} fields={skinFields} />);
    expect(card).toContain("Night routine");
    expect(card).toContain("20 s · person · voice · 6 beats");
    expect(card).toContain("Changes: Moment of use, Who, Concern, Visible on camera");
    expect(card).toContain("Suits: Night cream, Face cream, Moisturiser, Serum");
    expect(card).toContain(`href="/admin/templates/${nightRoutine.categoryId}/concepts/${nightRoutine.id}"`);
    expect(card).not.toContain("<video");
    expect(card).toContain("No video yet");
  });
  it("shows the video once it has one, and says when it suits every type or is off", () => {
    const card = renderToStaticMarkup(<ConceptCard concept={{ ...nightRoutine, clipUrl: "https://storage.example/templates/clips/x.mp4", productTypes: [], active: false }} fields={skinFields} />);
    expect(card).toContain('<video');
    expect(card).toContain("Suits: all types");
    expect(card).toContain("Off");
  });
});
