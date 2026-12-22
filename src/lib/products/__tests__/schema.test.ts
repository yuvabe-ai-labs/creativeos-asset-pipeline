import { describe, it, expect } from "vitest";
import { ProductFormSchema, SOURCE_LABEL } from "../schema";
import { emptyDetails } from "../answers";

describe("product form schema", () => {
  it("refuses a product with no name, no picture or no product type", () => {
    const ok = { categoryId: crypto.randomUUID(), name: " Kojic Night Cream ", productType: "Night cream", pictures: [{ url: "https://x/y.jpg" }], details: emptyDetails() };
    expect(ProductFormSchema.parse(ok).name).toBe("Kojic Night Cream");
    expect(ProductFormSchema.safeParse({ ...ok, name: " " }).error?.issues[0].message).toBe("Give the product a name.");
    expect(ProductFormSchema.safeParse({ ...ok, pictures: [] }).error?.issues[0].message).toBe("Add at least one picture.");
    expect(ProductFormSchema.safeParse({ ...ok, productType: "" }).error?.issues[0].message).toBe("Pick the product type.");
  });
  const JOB = "22222222-2222-4222-8222-222222222222";
  const old = () => ({ categoryId: crypto.randomUUID(), name: "N", productType: "Night cream", pictures: [{ url: "https://x/y.jpg" }], details: { fixed: {}, variable: {}, own: { name: false, productType: false } } });
  it("accepts a form saved before the page link: no page, no claims", () => {
    const parsed = ProductFormSchema.parse(old());
    expect(parsed.page).toBeNull();
    expect(parsed.details.maySay).toEqual({ values: [], removed: [] });
  });
  it("refuses a page whose link is not a web address, and keeps a good one", () => {
    expect(ProductFormSchema.safeParse({ ...old(), page: { url: "notalink", jobId: JOB } }).success).toBe(false);
    expect(ProductFormSchema.parse({ ...old(), page: { url: "https://shop.example/p", jobId: JOB } }).page).toEqual({ url: "https://shop.example/p", jobId: JOB });
  });
  it("names every source", () => {
    expect(SOURCE_LABEL).toEqual({ page: "Product page", pictures: "Pictures", suggested: "Suggested", you: "You", brand_kb: "Brand KB" });
  });
});
