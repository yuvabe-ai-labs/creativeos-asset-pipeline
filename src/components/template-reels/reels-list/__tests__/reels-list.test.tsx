import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { ProductInProgress } from "@/lib/products/progress";
import type { ReelRow } from "@/lib/reels/schema";

vi.mock("@/hooks/queries/ai-models", () => ({ useAiCatalog: () => ({ isPending: false, data: undefined }) }));

import { ReelsList } from "../reels-list";

const row = (over: Partial<ReelRow>): ReelRow => ({
  id: "r1", batchId: "b1", clientId: "c1", clientName: "Acme Skin", clientSlug: "acme", title: "The last step before bed", productName: "Calm Night Cream",
  conceptName: "Night routine", status: "ready", error: null, credits: 72, startedBy: "Asha", mine: true, createdAt: "2026-12-22T10:00:00Z", clip: null, finish: null, waits: false, ...over,
});
const rows = [row({}), row({ id: "r2", status: "failed", error: "Some sketches could not be drawn.", mine: false, startedBy: "Ravi" }), row({ id: "r3", status: "drawing", credits: 1240 })];
const render = (over: Partial<Parameters<typeof ReelsList>[0]> = {}) =>
  renderToStaticMarkup(<ReelsList rows={rows} showBrand={false} {...over} />);
const text = (markup: string) => markup.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ");

describe("ReelsList", () => {
  it("lists each reel with its product and concept, who started it, its state and its cost", () => {
    const line = text(render());
    expect(line).toContain("The last step before bed");
    expect(line).toContain("Calm Night Cream · Night routine");
    expect(line).toContain("Ravi");
    expect(line).toContain("Check the board");
    expect(line).toContain("Drawing the board");
    expect(line).toContain("1,240");
    expect(line).toMatch(/Needs you.*The app is working/);
  });
  it("shows a failed reel's error in place of its state", () => {
    const line = text(render());
    expect(line).toContain("Some sketches could not be drawn.");
    expect(line).not.toContain("Needs a fix");
  });
  it("gives each row one link, to that reel on its page of boards", () => {
    const markup = render();
    const links = markup.match(/<a\b[^>]*>/g) ?? [];
    expect(links).toHaveLength(3);
    expect(markup).toContain('href="/clients/acme/scripts/template/reels/b1#reel-r1"');
    expect(markup).toContain('href="/clients/acme/scripts/template/reels/b1#reel-r3"');
    expect(text(markup).match(/Open board/g)).toHaveLength(3);
  });
  it("names the brand only across brands", () => {
    expect(text(render())).not.toContain("Acme Skin");
    expect(text(render({ showBrand: true }))).toContain("Acme Skin");
  });
  it("says so when there are no reels, with the action given", () => {
    const none = render({ rows: [], emptyAction: <a href="/start">From a template</a> });
    expect(text(none)).toContain("No reels yet.");
    expect(none).toContain('href="/start"');
  });
  it("has no filter: everyone's reels are listed", () => {
    const markup = render();
    expect(markup).not.toContain('role="tab"');
    expect(text(markup)).toContain("Ravi");
    expect(text(markup).match(/Open board/g)).toHaveLength(3);
  });
  it("opens every reel on its board, where its clip is, and names the clip's state", () => {
    const clips = [row({ id: "c1", clip: "ready" }), row({ id: "c2", clip: "making" }), row({ id: "c3", clip: "failed" })];
    const markup = render({ rows: clips });
    expect(text(markup)).toMatch(/Needs you.*Needs a fix.*The app is working.*Making the clip.*Done.*Clip made/);
    for (const id of ["c1", "c2", "c3"]) expect(markup).toContain(`href="/clients/acme/scripts/template/reels/b1#reel-${id}"`);
    // The clips have no page of their own any more.
    expect(markup).not.toContain("/make");
    expect(text(markup).match(/Open reel/g)).toHaveLength(3);
    expect(text(markup)).not.toContain("Open board");
  });
  describe("products being added", () => {
    const product = (over: Partial<ProductInProgress> = {}): ProductInProgress => ({
      id: "p1", clientId: "c1", clientName: "Acme Skin", clientSlug: "acme", title: "shop.example.com/products/night-cream", group: "working",
      label: "Reading the page…", failed: false, startedBy: "Asha", href: "/clients/acme/scripts/template?page=p1", createdAt: "2026-12-30T10:00:00Z", ...over,
    });
    it("a product being read is listed under The app is working, with its link, its line and a way back to it", () => {
      const markup = render({ rows: [], products: [product()] });
      const line = text(markup);
      expect(line).toMatch(/The app is working 1/);
      expect(line).toContain("shop.example.com/products/night-cream");
      expect(line).toContain("Product being added");
      expect(line).toContain("Started by Asha");
      expect(line).toContain("Reading the page…");
      expect(markup).toContain('href="/clients/acme/scripts/template?page=p1"');
      expect(line).toContain("Open product");
      expect(line).not.toContain("No reels yet");
    });
    it("a read that is done and not saved is under Needs you", () => {
      const line = text(render({ rows: [], products: [product({ group: "needs_you", label: "Finish adding the product" })] }));
      expect(line).toMatch(/Needs you 1/);
      expect(line).toContain("Finish adding the product");
    });
    it("counts with the reels of its group, and comes before them", () => {
      const line = text(render({ products: [product()] }));
      expect(line).toMatch(/The app is working 2/);
      expect(line.indexOf("shop.example.com")).toBeLessThan(line.indexOf("Drawing the board"));
    });
    it("names its brand across brands, and marks a failure like a failed reel", () => {
      const markup = render({ rows: [], showBrand: true, products: [product({ group: "needs_you", failed: true, label: "Couldn't read that page. Add pictures instead." })] });
      expect(text(markup)).toContain("Acme Skin · Product being added");
      expect(markup).toMatch(/text-destructive-text[^>]*>Couldn(&#x27;|')t read that page/);
    });
    it("leaves the reel rows exactly as they were", () => {
      expect(render({ products: [] })).toBe(render());
    });
  });
});
