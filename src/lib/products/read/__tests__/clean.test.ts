import { describe, it, expect } from "vitest";
import { cleanCategory, cleanProductRead } from "../clean";
import { skinCategory } from "../../__tests__/fixtures";

const skin = { ...skinCategory, active: true };

describe("cleanCategory", () => {
  it("accepts only a category that is switched on, and snaps the product type to its list", () => {
    expect(cleanCategory({ categoryKey: "skin", productType: "night creams", name: " Kojic Night Cream " }, [skin]))
      .toEqual({ category: skin, productType: "Night cream", name: "Kojic Night Cream" });
    expect(cleanCategory({ categoryKey: "skin", productType: "Lip balm", name: "X" }, [skin])?.productType).toBe(skin.productTypes[0]);
    expect(cleanCategory({ categoryKey: " Skin ", productType: "Serum", name: "X" }, [skin])?.category).toBe(skin);
    expect(cleanCategory({ categoryKey: "none", productType: "", name: "X" }, [skin])).toBeNull();
    expect(cleanCategory({ categoryKey: "food", productType: "", name: "X" }, [skin])).toBeNull();
    expect(cleanCategory({ categoryKey: "skin", productType: "Serum", name: "X" }, [skinCategory])).toBeNull();
  });
});

describe("cleanProductRead", () => {
  it("keeps only the category's own details, the right kind each, without empties or repeats", () => {
    const out = cleanProductRead(skin, { productType: "Night cream", name: "Kojic Night Cream" }, {
      fixed: [{ key: "what_it_is", value: " 2% kojic acid night cream ", source: "pictures" }, { key: "where_to_buy", value: " ", source: "pictures" },
        { key: "price", value: "₹499", source: "pictures" }, { key: "concern", value: "Dullness", source: "pictures" }, { key: "product_type", value: "Serum", source: "pictures" }],
      variable: [{ key: "concern", values: [{ value: "Pigmentation", source: "pictures" }, { value: "pigmentation ", source: "brand_kb" }, { value: "", source: "pictures" }] },
        { key: "what_it_is", values: [{ value: "x", source: "pictures" }] }],
    });
    expect(out.fixed).toEqual({ what_it_is: { value: "2% kojic acid night cream", source: "pictures" } });
    expect(out.variable).toEqual({ concern: [{ value: "Pigmentation", source: "pictures" }] });
    expect(out).toMatchObject({ supported: true, categoryId: skin.id, productType: "Night cream", name: "Kojic Night Cream" });
  });
  it("keeps the first non-empty answer when a key is answered twice", () => {
    const out = cleanProductRead(skin, { productType: "Serum", name: "X" }, {
      fixed: [{ key: "what_it_is", value: " ", source: "pictures" }, { key: "what_it_is", value: "first", source: "brand_kb" }, { key: "what_it_is", value: "second", source: "pictures" }],
      variable: [],
    });
    expect(out.fixed).toEqual({ what_it_is: { value: "first", source: "brand_kb" } });
  });
  it("holds values to their limits", () => {
    const long = "x".repeat(500);
    const out = cleanProductRead(skin, { productType: "Serum", name: long }, { fixed: [{ key: "what_it_is", value: long, source: "pictures" }],
      variable: [{ key: "who", values: Array.from({ length: 20 }, (_, i) => ({ value: `${long}${i}`, source: "pictures" as const })) }] });
    expect(out.name).toHaveLength(80);
    expect(out.fixed.what_it_is.value).toHaveLength(300);
    expect(out.variable.who).toHaveLength(12);
    expect(out.variable.who[0].value).toHaveLength(80);
  });
  it("takes one answer for an unticked detail and several for a ticked one", () => {
    const out = cleanProductRead(skin, { productType: "Serum", name: "X" }, {
      fixed: [{ key: "visible_on_camera", value: "Glossy tube", source: "pictures" }, { key: "who", value: "Wrong group", source: "pictures" }],
      variable: [{ key: "visible_on_camera", values: [{ value: "dropped", source: "pictures" }] }, { key: "who", values: [{ value: "New mothers", source: "brand_kb" }] }],
    });
    expect(out.fixed).toEqual({ visible_on_camera: { value: "Glossy tube", source: "pictures" } });
    expect(out.variable).toEqual({ who: [{ value: "New mothers", source: "brand_kb" }] });
  });
});
