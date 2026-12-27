import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { details, i1, i2, i3, i4, idea, night, product, skin } from "@/lib/reels/__tests__/fixtures";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));
vi.mock("@/hooks/queries/ai-models", () => ({ useAiCatalog: () => ({ isPending: false, data: undefined }) }));
const starting = vi.hoisted(() => ({ isPending: false, isSuccess: false }));
vi.mock("@/hooks/queries/reels", () => ({ useSketchCredits: () => 12, useAvatarCredits: () => 6, useStartReels: () => ({ mutate: vi.fn(), isPending: starting.isPending, isSuccess: starting.isSuccess, error: null }) }));
vi.mock("@/components/permissions/use-can", () => ({ useCan: () => true }));
vi.mock("../use-ideas", () => ({ useIdeas: vi.fn() }));

import { useIdeas } from "../use-ideas";
import { ConceptIdeas } from "../concept-ideas";

type Api = ReturnType<typeof useIdeas>;
const noop = () => {};
function api(over: Partial<Api> = {}): Api {
  return { conceptId: null, pickConcept: noop, stories: "", setStories: noop, ideas: [], ticked: [], toggle: noop, write: noop,
    writing: false, lines: [], error: null, picks: [], ...over };
}
const props = { clientId: "c1", clientSlug: "acme", product, category: skin, concepts: [night], batchId: null, spent: 0 };
const render = (over: Partial<typeof props> & { conceptsHref?: string } = {}) => renderToStaticMarkup(<ConceptIdeas {...props} {...over} />);
const text = (markup: string) => markup.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ");
const count = (markup: string, part: string) => markup.split(part).length - 1;

beforeEach(() => { starting.isPending = false; starting.isSuccess = false; vi.mocked(useIdeas).mockReturnValue(api()); });

describe("ConceptIdeas", () => {
  it("says so, and offers nothing to press, when no concept suits the product", () => {
    const markup = render({ concepts: [] });
    expect(text(markup)).toContain("No concept suits this product yet.");
    expect(markup).not.toContain("<button");
    expect(markup).not.toContain("/admin/");
  });
  it("shows an idea's story in one sentence under its title, and nothing for an idea without one", () => {
    vi.mocked(useIdeas).mockReturnValue(api({ conceptId: night.id, ideas: [{ ...i1, premise: "She is outside all day, but every sunscreen leaves her face white, so she had stopped wearing one, until this." }, i2], ticked: [] }));
    expect(count(text(render()), "She is outside all day, but every sunscreen leaves her face white, so she had stopped wearing one, until this.")).toBe(1);
  });
  it("links to where concepts are added, for someone who may open Admin", () => {
    const markup = render({ concepts: [], conceptsHref: "/admin/templates/cat-1" });
    expect(markup).toMatch(/<a[^>]*href="\/admin\/templates\/cat-1"[^>]*>Add a concept in Admin<\/a>/);
  });
  it("shows the concepts, and no idea or checkbox, before Write ideas is pressed", () => {
    const markup = render();
    expect(text(markup)).toContain("Night routine");
    expect(text(markup)).toContain("Each clip is an example, made with another product.");
    expect(markup).not.toContain('role="checkbox"');
    expect(text(markup)).not.toContain("Tick up to 3");
  });
  it("offers Write ideas only once a concept is picked", () => {
    expect(text(render())).not.toContain("Write ideas");
    vi.mocked(useIdeas).mockReturnValue(api({ conceptId: night.id }));
    const markup = render();
    expect(text(markup)).toContain("Write ideas");
    expect(markup).toContain("One line about a real person or moment.");
  });
  it("lists each idea with its angle, place and story, and a box to tick", () => {
    const told = idea("i5", { story: "My sister before her wedding" });
    vi.mocked(useIdeas).mockReturnValue(api({ conceptId: night.id, ideas: [i1, i2, told], ticked: [i1] }));
    const markup = render();
    expect(count(markup, 'role="checkbox"')).toBe(3);
    expect(count(markup, 'aria-checked="true"')).toBe(1);
    expect(text(markup)).toContain("Tick up to 3. Each becomes its own reel.");
    expect(text(markup)).toContain("Concern 1 · Moment 1 · Who 1");
    expect(text(markup)).toContain("Bathroom mirror");
    expect(text(markup)).toContain("My sister before her wedding");
  });
  it("shows the rule an idea breaks, as a warning: it can still be ticked; a fourth idea can't", () => {
    const broken = idea("bad", { breaks: "No medical claims" });
    vi.mocked(useIdeas).mockReturnValue(api({ conceptId: night.id, ideas: [i1, i2, broken], ticked: [i1] }));
    const markup = render();
    expect(text(markup)).toContain("Breaks a rule: No medical claims");
    expect(count(markup, "data-disabled")).toBe(0);
    vi.mocked(useIdeas).mockReturnValue(api({ conceptId: night.id, ideas: [i1, i2, i3, i4], ticked: [i1, i2, i3] }));
    expect(count(render(), "data-disabled")).toBe(1); // only the fourth idea
  });
  it("shows the cost of the boards beside Next, for the ideas ticked", () => {
    vi.mocked(useIdeas).mockReturnValue(api({ conceptId: night.id, ideas: [i1, i2], ticked: [i1, i2] }));
    const line = text(render({ spent: 300 }));
    // 2 reels × 6 shots × 12, and each reel's avatar, made before its board: 2 × 6.
    expect(line).toMatch(/Boards for 2 reels\s*·?\s*156\s*credits/);
    expect(line).toMatch(/Spent so far\s*·?\s*300\s*credits/);
    expect(line).toContain("Next: boards");
  });
  it("does not let Next be pressed with nothing ticked", () => {
    vi.mocked(useIdeas).mockReturnValue(api({ conceptId: night.id, ideas: [i1] }));
    expect(render()).toMatch(/<button[^>]*disabled=""[^>]*>(?:(?!<\/button>).)*Next: boards/);
  });
  it("Next can't be pressed a second time while the boards page opens", () => {
    vi.mocked(useIdeas).mockReturnValue(api({ conceptId: night.id, ideas: [i1], ticked: [i1] }));
    expect(render()).not.toMatch(/<button[^>]*disabled=""[^>]*>(?:(?!<\/button>).)*Next: boards/);
    starting.isSuccess = true;
    expect(render()).toMatch(/<button[^>]*disabled=""[^>]*>(?:(?!<\/button>).)*Opening the boards/);
  });
  it("says what the writing is doing, and shows its failure with the ideas still on the page", () => {
    vi.mocked(useIdeas).mockReturnValue(api({ conceptId: night.id, ideas: [i1], writing: false, error: "Could not write ideas. Try again.",
      lines: [{ text: "Could not write ideas. Try again.", state: "failed" }] }));
    const markup = text(render());
    expect(markup).toContain("Could not write ideas. Try again.");
    expect(markup).toContain("Idea i1");
  });
  it("links to the product when it has too few answers for ideas, or for five of them", () => {
    const short = { ...product, details: details({ who: 0, concern: 2, moment: 2 }) };
    vi.mocked(useIdeas).mockReturnValue(api({ conceptId: night.id, error: 'Add more answers to "Who" on the product to get ideas.',
      lines: [{ text: 'Add more answers to "Who" on the product to get ideas.', state: "failed" }] }));
    expect(render({ product: short })).toContain(`href="/clients/acme/scripts/template/products/${product.id}"`);
    const few = { ...product, details: details({ who: 1, concern: 2, moment: 1 }) };
    vi.mocked(useIdeas).mockReturnValue(api({ conceptId: night.id, ideas: [i1, i2] }));
    const markup = render({ product: few });
    expect(text(markup)).toContain("Add more answers to the product for more ideas.");
    expect(markup).toContain(`href="/clients/acme/scripts/template/products/${product.id}"`);
    expect(text(render())).not.toContain("Add more answers to the product for more ideas.");
  });
  it("uses only the design system's controls", () => {
    vi.mocked(useIdeas).mockReturnValue(api({ conceptId: night.id, ideas: [i1, i2], ticked: [i1] }));
    const markup = render();
    for (const tag of markup.match(/<(?:button|textarea|input)\b[^>]*>/g) ?? []) {
      expect(tag).toMatch(/data-slot="|aria-hidden="true"/); // a Base UI checkbox keeps a hidden input of its own
    }
    expect(markup).not.toContain("<select");
  });
});
