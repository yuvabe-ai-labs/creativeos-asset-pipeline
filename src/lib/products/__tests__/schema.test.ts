import { describe, it, expect } from "vitest";
import { ProductFormSchema } from "../schema";
import { emptyDetails } from "../answers";

describe("product form schema", () => {
  it("refuses a product with no name, no picture or no product type", () => {
    const ok = { categoryId: crypto.randomUUID(), name: " Kojic Night Cream ", productType: "Night cream", pictures: [{ url: "https://x/y.jpg" }], details: emptyDetails() };
    expect(ProductFormSchema.parse(ok).name).toBe("Kojic Night Cream");
    expect(ProductFormSchema.safeParse({ ...ok, name: " " }).error?.issues[0].message).toBe("Give the product a name.");
    expect(ProductFormSchema.safeParse({ ...ok, pictures: [] }).error?.issues[0].message).toBe("Add at least one picture.");
    expect(ProductFormSchema.safeParse({ ...ok, productType: "" }).error?.issues[0].message).toBe("Pick the product type.");
  });
});
