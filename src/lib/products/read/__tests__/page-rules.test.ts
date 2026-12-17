import { describe, expect, it } from "vitest";
import { skinCategory } from "../../__tests__/fixtures";
import { emptyDetails } from "../../answers";
import { mayStartReading, productCategoryToLoad, readingStarting, toProductForm, type ProductFormState } from "../view";

const state: ProductFormState = {
  categoryId: "skin", categoryName: "Skin", name: "Glow Serum", productType: "Serum",
  pictures: [{ url: "https://storage.example/a.jpg" }], details: emptyDetails(),
};

describe("toProductForm", () => {
  it("sends only what is stored: never the category's name", () => {
    const body = toProductForm(state);
    expect(body).not.toHaveProperty("categoryName");
    expect(Object.keys(body).sort()).toEqual(["categoryId", "details", "name", "pictures", "productType"]);
    expect(body.name).toBe("Glow Serum");
  });
});

describe("readingStarting", () => {
  it("is starting while the start request is in flight", () => {
    expect(readingStarting(true, null, null)).toBe(true);
  });
  it("is still starting once it answered, until the address carries the new job", () => {
    // The old job (failed or finished) is still in the address: no second start in that window.
    expect(readingStarting(false, "job-2", "job-1")).toBe(true);
    expect(readingStarting(false, "job-2", null)).toBe(true);
  });
  it("stops once the address carries it, or when nothing was started", () => {
    expect(readingStarting(false, "job-2", "job-2")).toBe(false);
    expect(readingStarting(false, null, "job-1")).toBe(false);
  });
});

describe("mayStartReading", () => {
  const ok = { starting: false, live: false, pictures: 1, uploading: false };
  it("allows a reading with a picture in and nothing else going on", () => {
    expect(mayStartReading(ok)).toBe(true);
  });
  it("never starts a second reading while one is starting or live", () => {
    expect(mayStartReading({ ...ok, starting: true })).toBe(false);
    expect(mayStartReading({ ...ok, live: true })).toBe(false);
  });
  it("waits for a picture, and for every upload to finish", () => {
    expect(mayStartReading({ ...ok, pictures: 0 })).toBe(false);
    expect(mayStartReading({ ...ok, uploading: true })).toBe(false);
  });
});

describe("productCategoryToLoad", () => {
  it("loads nothing when the product's category is switched on", () => {
    expect(productCategoryToLoad([skinCategory], skinCategory.id)).toBeNull();
  });
  it("loads the product's own category when it has since been switched off", () => {
    expect(productCategoryToLoad([], skinCategory.id)).toBe(skinCategory.id);
    expect(productCategoryToLoad([{ ...skinCategory, id: "other" }], skinCategory.id)).toBe(skinCategory.id);
  });
});
