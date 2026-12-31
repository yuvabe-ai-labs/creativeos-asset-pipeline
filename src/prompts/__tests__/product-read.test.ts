import { describe, it, expect } from "vitest";
import {
  buildCategoryUser, buildDetailsUser, rawCategorySchema, rawDetailsSchema, productReadPrompt,
  PRODUCT_CATEGORY_SYSTEM, PRODUCT_DETAILS_SYSTEM,
} from "../product-read";
import { skinFields, skinCategory as skin } from "@/lib/products/__tests__/fixtures";
import { PRODUCT_READ_MODEL } from "@/lib/products/constants";

describe("the product read prompts", () => {
  it("lists each category with its product types, and offers none", () => {
    const user = buildCategoryUser([{ key: "skin", name: "Skin", productTypes: ["Night cream", "Serum"] }], null);
    expect(user).toContain("skin — Skin: Night cream, Serum");
    expect(user).toContain("none");
  });
  it("gives the category call the page's text when there is one", () => {
    const cats = [{ key: "skin", name: "Skin", productTypes: ["Night cream"] }];
    expect(buildCategoryUser(cats, null)).not.toContain("The page:");
    expect(buildCategoryUser(cats, "PAGE TEXT")).toContain("The page:\nPAGE TEXT");
    expect(PRODUCT_CATEGORY_SYSTEM).toContain("When the page's text is given, take the name from it");
  });
  it("lists every detail but the product type, saying which take several values and which may be suggested", () => {
    const user = buildDetailsUser({ name: "Skin", fields: skinFields }, "Night cream", null);
    expect(user).toContain("- what_it_is — What it is (one answer): One line: the product and its strength");
    expect(user).toContain("- concern — Concern (several): Each skin concern it answers");
    expect(user).toContain("- who — Who (several) [may be suggested]: Kinds of person");
    expect(user).toContain("- visible_on_camera — Visible on camera (one answer) [may be suggested]");
    expect(user).not.toContain("product_type —");
    expect(user).toContain("Product type: Night cream");
    expect(user).not.toContain("skin_type"); expect(user).not.toContain("routine_step"); expect(user).not.toContain("cant_claim");
  });
  it("adds the page's text only when there is a page, and never the brand's knowledge base", () => {
    expect(buildDetailsUser(skin, "Night cream", null)).not.toContain("The page:");
    expect(buildDetailsUser(skin, "Night cream", "PAGE TEXT")).toContain("The page:\nPAGE TEXT");
    expect(buildDetailsUser(skin, "Night cream", "PAGE TEXT")).not.toMatch(/knowledge base/i);
  });
  it("never shows the model the words fixed or variable in the user text", () => {
    expect(buildDetailsUser({ name: "Skin", fields: skinFields }, "Serum", null)).not.toMatch(/fixed|variable/i);
  });
  it("says what each system text asks for", () => {
    expect(PRODUCT_CATEGORY_SYSTEM).toContain("none");
    expect(PRODUCT_CATEGORY_SYSTEM).toContain("as printed on the pack");
    expect(PRODUCT_CATEGORY_SYSTEM).toContain("kind: what the product is");
    expect(PRODUCT_CATEGORY_SYSTEM).toContain("also when categoryKey is none");
    expect(PRODUCT_DETAILS_SYSTEM).not.toMatch(/knowledge base|brand_kb/i);
    for (const w of ["Never guess", "Where both say something, use the page", "copied exactly, at most 15 words", "may be suggested", "Never a result on the skin or body", "maySay", "Never suggest one",
      'Put each detail marked "one answer" in the list named fixed, and each marked "several" in the list named variable.']) expect(PRODUCT_DETAILS_SYSTEM).toContain(w);
  });
  it("accepts the answer shapes and refuses a source it does not know", () => {
    expect(rawCategorySchema.safeParse({ kind: "mug", categoryKey: "none", productType: "", name: "" }).success).toBe(true);
    const ok = { fixed: [{ key: "a", value: "b", source: "page", quote: "b" }], variable: [{ key: "c", values: [{ value: "d", source: "suggested", quote: "" }] }], maySay: [{ claim: "e", source: "pictures", quote: "" }] };
    expect(rawDetailsSchema.safeParse(ok).success).toBe(true);
    expect(rawDetailsSchema.safeParse({ ...ok, fixed: [{ key: "a", value: "b", source: "brand_kb", quote: "" }] }).success).toBe(false);
    expect(rawDetailsSchema.safeParse({ ...ok, maySay: [{ claim: "e", source: "suggested", quote: "" }] }).success).toBe(false);
  });
  it("names the prompt and its model", () => {
    expect(productReadPrompt).toEqual({ id: "product-read", version: "2.1.0", model: PRODUCT_READ_MODEL });
  });
});
