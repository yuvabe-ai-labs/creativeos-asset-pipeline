import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { ConceptCard } from "../templates/concept-card";
import { nightRoutine } from "@/lib/templates/__tests__/fixtures";

describe("ConceptCard", () => {
  it("sums the concept up and links to its page, with its idea where the video will be", () => {
    const card = renderToStaticMarkup(<ConceptCard concept={{ ...nightRoutine, clipUrl: null }} />);
    expect(card).toContain("Night routine");
    expect(card).toContain("20 s · person · voice · 2 shots");
    expect(card).not.toContain("Changes:");
    // Each type it suits is its own chip, straight under the name and above the description.
    const text = card.replace(/<[^>]+>/g, "|");
    for (const type of ["Night cream", "Face cream", "Moisturiser", "Serum"]) expect(text).toContain(`|${type}|`);
    expect(card.indexOf("Suits")).toBeGreaterThan(card.indexOf("Night routine"));
    expect(card.indexOf("Suits")).toBeLessThan(card.indexOf(nightRoutine.idea));
    expect(card).toContain(`href="/admin/templates/${nightRoutine.categoryId}/concepts/${nightRoutine.id}"`);
    expect(card).not.toContain("<video");
    expect(card).toContain("No video yet");
  });
  it("shows the video once it has one, and says when it suits every type or is off", () => {
    const card = renderToStaticMarkup(<ConceptCard concept={{ ...nightRoutine, clipUrl: "https://storage.example/templates/clips/x.mp4", productTypes: [], active: false }} />);
    expect(card).toContain('<video');
    expect(card.replace(/<[^>]+>/g, "|")).toContain("|All types|");
    expect(card).toContain("Off");
  });
});
