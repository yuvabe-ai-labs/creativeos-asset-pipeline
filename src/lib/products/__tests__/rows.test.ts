import { describe, it, expect } from "vitest";
import { toProduct, toSummary } from "../rows";
import { emptyDetails } from "../answers";

const row = (over: Record<string, unknown> = {}) => ({
  id: "p1", client_id: "c1", category_id: "cat1", name: "Kojic Night Cream", product_type: "Night cream",
  pictures: [{ url: "https://s/a.jpg" }, { url: "https://s/b.jpg" }],
  details: { fixed: { what_it_is: { value: "Cream", source: "pictures", found: "Cream" } }, variable: { concern: { values: [{ value: "Acne", source: "you" }], removed: ["Dull"] } }, own: { name: true, productType: false } },
  ...over,
});

describe("product rows", () => {
  it("reads a product and treats wrong-shaped jsonb as empty", () => {
    const p = toProduct(row());
    expect(p).toMatchObject({ id: "p1", clientId: "c1", categoryId: "cat1", name: "Kojic Night Cream", productType: "Night cream" });
    expect(p.pictures).toEqual([{ url: "https://s/a.jpg" }, { url: "https://s/b.jpg" }]);
    expect(p.details.variable.concern).toEqual({ values: [{ value: "Acne", source: "you" }], removed: ["Dull"] });
    expect(p.details.own).toEqual({ name: true, productType: false });
    const bad = toProduct(row({ pictures: null, details: [] }));
    expect(bad.pictures).toEqual([]);
    expect(bad.details).toEqual(emptyDetails());
    const half = toProduct(row({ pictures: [{ url: 3 }, "x", { url: "ok" }], details: { fixed: { a: "no", b: { value: 1 } }, variable: { c: { values: "no" } }, own: 5 } }));
    expect(half.pictures).toEqual([{ url: "ok" }]);
    expect(half.details.fixed).toEqual({});
    expect(half.details.variable.c).toEqual({ values: [], removed: [] });
    expect(half.details.own).toEqual({ name: false, productType: false });
  });
  it("gives a summary the first picture, or none", () => {
    expect(toSummary({ id: "p1", name: "N", product_type: "T", pictures: [{ url: "u1" }, { url: "u2" }], template_categories: { name: "Skin" } }))
      .toEqual({ id: "p1", name: "N", categoryName: "Skin", productType: "T", pictureUrl: "u1" });
    expect(toSummary({ id: "p2", name: "N", product_type: "T", pictures: null, template_categories: [{ name: "Skin" }] }).pictureUrl).toBeNull();
    expect(toSummary({ id: "p2", name: "N", product_type: "T", pictures: [], template_categories: null }).categoryName).toBe("");
  });
});
