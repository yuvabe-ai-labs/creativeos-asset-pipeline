import { describe, it, expect } from "vitest";
import { cleanCategory, cleanKind, cleanProductRead, quoteOnPage } from "../clean";
import { skinCategory } from "../../__tests__/fixtures";

const skin = { ...skinCategory, active: true };

describe("cleanCategory", () => {
  it("accepts only a category that is switched on, and snaps the product type to its list", () => {
    expect(cleanCategory({ kind: "", categoryKey: "skin", productType: "night creams", name: " Kojic Night Cream " }, [skin]))
      .toEqual({ category: skin, productType: "Night cream", name: "Kojic Night Cream" });
    expect(cleanCategory({ kind: "", categoryKey: "skin", productType: "Lip balm", name: "X" }, [skin])?.productType).toBe(skin.productTypes[0]);
    expect(cleanCategory({ kind: "", categoryKey: " Skin ", productType: "Serum", name: "X" }, [skin])?.category).toBe(skin);
    expect(cleanCategory({ kind: "", categoryKey: "none", productType: "", name: "X" }, [skin])).toBeNull();
    expect(cleanCategory({ kind: "", categoryKey: "food", productType: "", name: "X" }, [skin])).toBeNull();
    expect(cleanCategory({ kind: "", categoryKey: "skin", productType: "Serum", name: "X" }, [skinCategory])).toBeNull();
  });
  it("tidies what the product was taken to be: one short phrase, no quotes or full stop", () => {
    expect(cleanKind(' "Coffee  mug". ')).toBe("Coffee mug");
    expect(cleanKind(undefined)).toBe("");
    expect(cleanKind("x".repeat(90))).toHaveLength(40);
  });
});

const PAGE = "DERMDOC 2% Kojic Acid Night Cream.\nHelps target \u201cdark spots\u201d and\nhyperpigmentation. Sold by Purplle.";
const picked = { productType: "Night cream", name: "Kojic Night Cream" };
type Src = "page" | "pictures" | "suggested";
const one = (key: string, value: string, source: Src = "pictures", quote = "") => ({ key, value, source, quote });
const val = (value: string, source: Src = "pictures", quote = "") => ({ value, source, quote });
const s = (value: string) => val(value, "suggested");
const raw = (over: Partial<Parameters<typeof cleanProductRead>[2]> = {}) => ({ fixed: [], variable: [], maySay: [], ...over });

describe("quoteOnPage", () => {
  it.each([
    ["helps target dark spots", true],
    ['Helps target "dark spots" and hyperpigmentation', true],
    ["2% Kojic Acid", true],
    ["2 % kojic acid", true],
    ["cures acne", false],
    ["", false],
    ["  ", false],
  ])("%s → %s", (quote, want) => expect(quoteOnPage(quote, PAGE)).toBe(want));
  it("is false with no page", () => expect(quoteOnPage("anything", null)).toBe(false));
  it("reads through a link in the page's words (final review)", () => {
    const linked = "Helps fade [dark spots](https://shop.example/c/dark-spots?ref=pdp) in 4 weeks. 2 % kojic acid.";
    expect(quoteOnPage("helps fade dark spots in 4 weeks", linked)).toBe(true);
    expect(quoteOnPage("2% Kojic Acid", linked)).toBe(true);
    expect(quoteOnPage("shop example", linked)).toBe(false);
  });
  it("reads a page in another script", () => expect(quoteOnPage("त्वचा को निखारे", "यह क्रीम त्वचा को, निखारे!")).toBe(true));
});

describe("cleanProductRead", () => {
  it("keeps only the category's own details, the right kind each, without empties or repeats", () => {
    const out = cleanProductRead(skin, picked, raw({
      fixed: [one("what_it_is", " 2% kojic acid night cream "), one("where_to_buy", " "), one("price", "₹499"), one("concern", "Dullness"), one("product_type", "Serum")],
      variable: [{ key: "concern", values: [val("Pigmentation"), val("pigmentation "), val("")] }, { key: "what_it_is", values: [val("x")] }],
    }), null);
    expect(out.fixed).toEqual({ what_it_is: { value: "2% kojic acid night cream", source: "pictures" } });
    expect(out.variable).toEqual({ concern: [{ value: "Pigmentation", source: "pictures" }] });
    expect(out).toMatchObject({ supported: true, categoryId: skin.id, productType: "Night cream", name: "Kojic Night Cream", maySay: [] });
  });
  it("holds values to their limits", () => {
    const long = "x".repeat(500);
    const out = cleanProductRead(skin, { productType: "Serum", name: long }, raw({
      fixed: [one("what_it_is", long)],
      variable: [{ key: "who", values: Array.from({ length: 20 }, (_, i) => val(`${long}${i}`)) }],
      maySay: Array.from({ length: 20 }, (_, i) => ({ claim: `${i}${long}`, source: "pictures" as const, quote: "" })),
    }), null);
    expect(out.name).toHaveLength(80);
    expect(out.fixed.what_it_is.value).toHaveLength(300);
    expect(out.variable.who).toHaveLength(12);
    expect(out.variable.who[0].value).toHaveLength(80);
    expect(out.maySay).toHaveLength(12);
    expect(out.maySay[0].value).toHaveLength(160);
  });
  it("takes one answer for an unticked detail and several for a ticked one", () => {
    const out = cleanProductRead(skin, picked, raw({
      fixed: [one("visible_on_camera", "Glossy tube"), one("who", "Wrong group")],
      variable: [{ key: "visible_on_camera", values: [val("dropped")] }, { key: "who", values: [val("New mothers")] }],
    }), null);
    expect(out.fixed).toEqual({ visible_on_camera: { value: "Glossy tube", source: "pictures" } });
    expect(out.variable).toEqual({ who: [{ value: "New mothers", source: "pictures" }] });
  });
  it("the page wins over the pictures, whichever the model lists first", () => {
    const out = cleanProductRead(skin, picked, raw({
      fixed: [one("where_to_buy", "The brand's site"), one("where_to_buy", "Purplle", "page", "Sold by Purplle")],
    }), PAGE);
    expect(out.fixed.where_to_buy).toEqual({ value: "Purplle", source: "page" });
  });
  it("drops a page answer whose words are not on the page and falls back to the pictures", () => {
    const out = cleanProductRead(skin, picked, raw({
      fixed: [one("what_it_is", "A miracle cream", "page", "miracle cream"), one("what_it_is", "Night cream")],
    }), PAGE);
    expect(out.fixed.what_it_is).toEqual({ value: "Night cream", source: "pictures" });
  });
  it("leaves a detail not found when neither source survives", () => {
    const out = cleanProductRead(skin, picked, raw({ fixed: [one("what_it_is", "A miracle cream", "page", "miracle cream")] }), PAGE);
    expect(out.fixed.what_it_is).toBeUndefined();
  });
  it("drops every page answer when there is no page", () => {
    const out = cleanProductRead(skin, picked, raw({ fixed: [one("what_it_is", "Night cream", "page", "Night Cream")] }), null);
    expect(out.fixed).toEqual({});
  });
  it("suggests only for a detail with the tick, and never past three", () => {
    const out = cleanProductRead(skin, picked, raw({
      variable: [{ key: "who", values: [s("A student"), s("A new mum"), s("A runner"), s("A nurse")] }, { key: "concern", values: [s("Acne")] }],
      fixed: [one("what_it_is", "Probably a cream", "suggested"), one("visible_on_camera", "The jar being opened", "suggested")],
    }), PAGE);
    expect(out.variable.who.map((v) => v.value)).toEqual(["A student", "A new mum", "A runner"]);
    expect(out.variable.concern).toBeUndefined();
    expect(out.fixed).toEqual({ visible_on_camera: { value: "The jar being opened", source: "suggested" } });
  });
  it("tops a list up to three after what the sources give, found values first", () => {
    const out = cleanProductRead(skin, picked, raw({
      variable: [{ key: "who", values: [s("A student"), val("Dull skin", "page", "hyperpigmentation"), s("A new mum"), s("A runner")] }],
    }), PAGE);
    expect(out.variable.who).toEqual([{ value: "Dull skin", source: "page" }, { value: "A student", source: "suggested" }, { value: "A new mum", source: "suggested" }]);
  });
  it("a single-line detail takes a suggestion only when nothing was found", () => {
    const out = cleanProductRead(skin, picked, raw({
      fixed: [one("visible_on_camera", "The jar being opened", "suggested"), one("visible_on_camera", "A white jar with a gold lid")],
    }), null);
    expect(out.fixed.visible_on_camera).toEqual({ value: "A white jar with a gold lid", source: "pictures" });
  });
  it("keeps a checked page claim and a pack claim, drops an unchecked one and a repeat", () => {
    const out = cleanProductRead(skin, picked, raw({ maySay: [
      { claim: "Dermatologically tested", source: "pictures", quote: "" },
      { claim: " Targets dark spots ", source: "page", quote: "helps target dark spots" },
      { claim: "Cures acne", source: "page", quote: "cures acne" },
      { claim: "targets dark spots", source: "pictures", quote: "" },
      { claim: " ", source: "pictures", quote: "" },
    ] }), PAGE);
    expect(out.maySay).toEqual([{ value: "Targets dark spots", source: "page" }, { value: "Dermatologically tested", source: "pictures" }]);
  });
});
