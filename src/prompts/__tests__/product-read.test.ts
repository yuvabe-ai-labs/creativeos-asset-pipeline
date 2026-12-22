import { describe, it, expect } from "vitest";
import {
  buildCategoryUser, buildDetailsUser, rawCategorySchema, rawDetailsSchema, productReadPrompt,
  PRODUCT_CATEGORY_SYSTEM, PRODUCT_DETAILS_SYSTEM,
} from "../product-read";
import { skinFields, skinCategory as skin } from "@/lib/products/__tests__/fixtures";
import { PRODUCT_READ_MODEL } from "@/lib/products/constants";

describe("the product read prompts", () => {
  it("lists each category with its product types, and offers none", () => {
    const user = buildCategoryUser([{ key: "skin", name: "Skin", productTypes: ["Night cream", "Serum"] }]);
    expect(user).toContain("skin — Skin: Night cream, Serum");
    expect(user).toContain("none");
  });
  it("lists every detail but the product type, saying which take several values", () => {
    const user = buildDetailsUser({ name: "Skin", fields: skinFields }, "Night cream", "DermDoc never says 'removes'.");
    expect(user).toContain("what_it_is — What it is (one answer): One line: the product and its strength");
    expect(user).toContain("concern — Concern (several): Each skin concern it answers");
    expect(user).not.toContain("product_type —");
    expect(user).toContain("Product type: Night cream");
    expect(user).toContain("DermDoc never says 'removes'.");
  });
  it("asks for one answer or several by the tick, and never for the removed details", () => {
    const u = buildDetailsUser(skin, "Night cream", "");
    expect(u).toContain("- visible_on_camera — Visible on camera (one answer)");
    expect(u).toContain("- who — Who (several)");
    expect(u).not.toContain("skin_type"); expect(u).not.toContain("routine_step");
  });
  it("says so when the brand has no KB text", () => {
    expect(buildDetailsUser({ name: "Skin", fields: skinFields }, "Serum", "")).toContain("The brand has no knowledge base yet.");
  });
  it("never shows the model the words fixed or variable", () => {
    const user = buildDetailsUser({ name: "Skin", fields: skinFields }, "Serum", "");
    expect(user).not.toMatch(/fixed|variable/i);
  });
  it("ties each kind of detail to its list in the system text", () => {
    expect(PRODUCT_DETAILS_SYSTEM).toContain('Put each detail marked "one answer" in the list named fixed, and each detail marked "several" in the list named variable.');
  });
  it("says what each system text asks for", () => {
    expect(PRODUCT_CATEGORY_SYSTEM).toContain("none");
    expect(PRODUCT_CATEGORY_SYSTEM).toContain("as printed on the pack");
    for (const w of ["Never guess", "brand_kb", "one answer", "several", "forbids"]) expect(PRODUCT_DETAILS_SYSTEM).toContain(w);
  });
  it("accepts the answer shapes and refuses a source it does not know", () => {
    expect(rawCategorySchema.safeParse({ categoryKey: "none", productType: "", name: "" }).success).toBe(true);
    const ok = { fixed: [{ key: "a", value: "b", source: "pictures" }], variable: [{ key: "c", values: [{ value: "d", source: "brand_kb" }] }] };
    expect(rawDetailsSchema.safeParse(ok).success).toBe(true);
    expect(rawDetailsSchema.safeParse({ ...ok, fixed: [{ key: "a", value: "b", source: "you" }] }).success).toBe(false);
  });
  it("names the prompt and its model", () => {
    expect(productReadPrompt).toEqual({ id: "product-read", version: "1.0.0", model: PRODUCT_READ_MODEL });
  });
});
