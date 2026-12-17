import { describe, it, expect } from "vitest";
import { emptyDetails, detailsFromRead, mergeReading, setFixed, addValue, removeValue, detailsForFields, sourceLabel, detailsForCategory } from "../answers";
import { LIMITS } from "../schema";
import { skinFields } from "./fixtures";

const read = (over = {}) => ({ supported: true as const, categoryId: "c1", name: "Kojic Night Cream", productType: "Night cream",
  fixed: { what_it_is: { value: "2% kojic acid night cream", source: "pictures" as const } },
  variable: { concern: [{ value: "Pigmentation", source: "pictures" as const }, { value: "Dullness", source: "brand_kb" as const }] }, ...over });

describe("product answers", () => {
  it("turns a first reading into details, with what was found kept beside each answer", () => {
    const d = detailsFromRead(read());
    expect(d.fixed.what_it_is).toEqual({ value: "2% kojic acid night cream", source: "pictures", found: "2% kojic acid night cream" });
    expect(d.variable.concern.values.map((v) => v.value)).toEqual(["Pigmentation", "Dullness"]);
    expect(d.own).toEqual({ name: false, productType: false });
  });
  it("marks an answer the person typed as theirs and keeps what the app found", () => {
    const d = setFixed(detailsFromRead(read()), "what_it_is", "Night cream with kojic acid");
    expect(d.fixed.what_it_is).toEqual({ value: "Night cream with kojic acid", source: "you", found: "2% kojic acid night cream" });
    expect(setFixed(d, "where_to_buy", "  Purplle ").fixed.where_to_buy).toEqual({ value: "Purplle", source: "you", found: "" });
  });
  it("a new reading never changes a person's answer, and refreshes the rest", () => {
    let d = setFixed(detailsFromRead(read()), "what_it_is", "Mine");
    d = mergeReading(d, read({ fixed: { what_it_is: { value: "New", source: "pictures" }, key_ingredient: { value: "Kojic acid", source: "pictures" } } }));
    expect(d.fixed.what_it_is).toEqual({ value: "Mine", source: "you", found: "New" });
    expect(d.fixed.key_ingredient.value).toBe("Kojic acid");
  });
  it("a new reading keeps added values, never brings back removed ones, and adds no repeats", () => {
    let d = detailsFromRead(read());
    d = removeValue(d, "concern", "Dullness");
    d = addValue(d, "concern", "Dark spots");
    expect(d.variable.concern.removed).toEqual(["Dullness"]);
    d = mergeReading(d, read({ variable: { concern: [{ value: "dullness", source: "pictures" }, { value: "pigmentation", source: "pictures" }, { value: "Uneven tone", source: "pictures" }] } }));
    expect(d.variable.concern.values).toEqual([
      { value: "pigmentation", source: "pictures" }, { value: "Uneven tone", source: "pictures" }, { value: "Dark spots", source: "you" },
    ]);
  });
  it("a new reading of 12 values never drops the values the person added", () => {
    let d = detailsFromRead(read({ variable: { concern: [] } }));
    d = addValue(addValue(d, "concern", "Mine one"), "concern", "Mine two");
    const twelve = Array.from({ length: 12 }, (_, i) => ({ value: `r${i}`, source: "pictures" as const }));
    const row = mergeReading(d, read({ variable: { concern: twelve } })).variable.concern.values;
    expect(row).toHaveLength(12);
    expect(row.slice(-2)).toEqual([{ value: "Mine one", source: "you" }, { value: "Mine two", source: "you" }]);
  });
  it("a reading that matches a value the person added does not take it over", () => {
    let d = addValue(emptyDetails(), "concern", "Dark spots");
    d = mergeReading(d, read({ variable: { concern: [{ value: "dark spots", source: "pictures" }] } }));
    expect(d.variable.concern.values).toEqual([{ value: "Dark spots", source: "you" }]);
    d = mergeReading(d, read({ variable: { concern: [{ value: "Other", source: "pictures" }] } }));
    expect(d.variable.concern.values).toContainEqual({ value: "Dark spots", source: "you" });
  });
  it("removing a value the person added leaves nothing behind; adding a repeat or a 13th does nothing", () => {
    let d = addValue(emptyDetails(), "who", "New mum");
    expect(removeValue(d, "who", "New mum").variable.who).toEqual({ values: [], removed: [] });
    expect(addValue(d, "who", " new mum ").variable.who.values).toHaveLength(1);
    for (let i = 0; i < 20; i++) d = addValue(d, "who", `v${i}`);
    expect(d.variable.who.values).toHaveLength(12);
  });
  it("does not change its input", () => {
    const d = detailsFromRead(read());
    const frozen = JSON.stringify(d);
    setFixed(d, "what_it_is", "x"); addValue(d, "concern", "y"); removeValue(d, "concern", "Pigmentation"); mergeReading(d, read());
    expect(JSON.stringify(d)).toBe(frozen);
  });
  it("lays details out by the category's fields as they are now", () => {
    const fields = [
      { key: "product_type", name: "Product type", hint: "", kind: "fixed" as const },
      { key: "what_it_is", name: "What it is", hint: "", kind: "fixed" as const },
      { key: "new_field", name: "Shelf life", hint: "", kind: "fixed" as const },
      { key: "concern", name: "Concern", hint: "", kind: "variable" as const },
    ];
    const d = { ...detailsFromRead(read()), fixed: { ...detailsFromRead(read()).fixed, gone: { value: "x", source: "you" as const, found: "" } } };
    const laid = detailsForFields(d, fields);
    expect(laid.fixed.map((r) => r.field.key)).toEqual(["what_it_is", "new_field"]);
    expect(laid.fixed[1].answer).toEqual({ value: "", source: null, found: "" });
    expect(laid.variable.map((r) => r.field.key)).toEqual(["concern"]);
  });
  it("says where an answer came from", () => {
    expect(sourceLabel("brand_kb", "x")).toBe("Brand KB");
    expect(sourceLabel("you", "x")).toBe("You");
    expect(sourceLabel(null, "")).toBe("Not found");
    expect(sourceLabel("pictures", "")).toBe("Not found");
  });

  describe("detailsForCategory", () => {
    const base = () => ({ ...emptyDetails(), own: { name: true, productType: false } });
    it("drops keys the category doesn't ask for, keys of the wrong kind, and product_type", () => {
      const d = {
        ...base(),
        fixed: {
          what_it_is: { value: "Cream", source: "you" as const, found: "" },
          product_type: { value: "Serum", source: "you" as const, found: "" },
          concern: { value: "wrong kind", source: "you" as const, found: "" },
          nope: { value: "x", source: "you" as const, found: "" },
        },
        variable: {
          concern: { values: [{ value: "Acne", source: "you" as const }], removed: [] },
          what_it_is: { values: [{ value: "wrong kind", source: "you" as const }], removed: [] },
          nope: { values: [{ value: "x", source: "you" as const }], removed: [] },
        },
      };
      const out = detailsForCategory(d, skinFields);
      expect(Object.keys(out.fixed)).toEqual(["what_it_is"]);
      expect(Object.keys(out.variable)).toEqual(["concern"]);
      expect(out.own).toEqual({ name: true, productType: false });
    });
    it("trims every value and cuts to the limits, dropping empty values and capping a row", () => {
      const many = Array.from({ length: 20 }, (_, i) => ({ value: ` v${i} `, source: "you" as const }));
      const d = {
        ...base(),
        fixed: { what_it_is: { value: `  ${"a".repeat(400)}  `, source: "pictures" as const, found: "  f  " } },
        variable: {
          concern: { values: [{ value: "  ", source: "you" as const }, { value: "b".repeat(100), source: "you" as const }, ...many], removed: [" gone ", "  "] },
        },
      };
      const out = detailsForCategory(d, skinFields);
      expect(out.fixed.what_it_is.value).toHaveLength(LIMITS.fixed);
      expect(out.fixed.what_it_is.found).toBe("f");
      expect(out.variable.concern.values).toHaveLength(LIMITS.values);
      expect(out.variable.concern.values[0].value).toHaveLength(LIMITS.value);
      expect(out.variable.concern.values.every((v) => v.value === v.value.trim() && v.value !== "")).toBe(true);
      expect(out.variable.concern.removed).toEqual(["gone"]);
    });
    it("keeps an emptied fixed answer only when it remembers what was found", () => {
      const d = {
        ...base(),
        fixed: {
          what_it_is: { value: "  ", source: "you" as const, found: "Night cream" },
          where_to_buy: { value: "", source: null, found: "" },
        },
      };
      const out = detailsForCategory(d, skinFields);
      expect(out.fixed.what_it_is).toEqual({ value: "", source: "you", found: "Night cream" });
      expect(out.fixed).not.toHaveProperty("where_to_buy");
    });
  });
});
