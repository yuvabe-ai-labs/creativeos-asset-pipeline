import { describe, it, expect, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/lib/actions/templates", () => ({ addTemplateCategoryAction: vi.fn() }));

import { TemplatesList } from "../templates/templates-list";
import { skin } from "@/lib/templates/__tests__/fixtures";

describe("Admin › Templates list", () => {
  it("lists each category with its state and a link to its page", () => {
    const html = renderToStaticMarkup(<TemplatesList categories={[{ ...skin, conceptCount: 6, clipCount: 4 }]} />);
    expect(html).toContain("Skin");
    expect(html).toContain("Off");
    expect(html).toContain("9 details · 5 rules");
    expect(html).toContain("6 concepts · 4 with a video");
    expect(html).toContain(`href="/admin/templates/${skin.id}"`);
    expect(html).toContain("Add a category");
    expect(html).not.toContain("No categories yet");
  });
  it("says what a category is when there are none, with the one thing to do", () => {
    const none = renderToStaticMarkup(<TemplatesList categories={[]} />);
    expect(none).toContain("No categories yet");
    expect(none).toContain("A category is a kind of product, like Skin or Hair. Add one to start.");
    expect(none).toContain("Add a category");
  });
});
