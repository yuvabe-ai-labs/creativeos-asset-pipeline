import { describe, it, expect } from "vitest";
import { emptyDetails, detailsFromRead, mergeReading, setFixed, addValue, removeValue, detailsForFields, sourceLabel, detailsForCategory, answerAsLine, answerAsList, normaliseDetails, touched, addClaim, removeClaim } from "../answers";
import { LIMITS, type ReadSource, type VariableAnswer } from "../schema";
import { skinFields } from "./fixtures";

const read = (over = {}) => ({ supported: true as const, categoryId: "c1", name: "Kojic Night Cream", productType: "Night cream",
  fixed: { what_it_is: { value: "2% kojic acid night cream", source: "pictures" as const } },
  variable: { concern: [{ value: "Pigmentation", source: "pictures" as const }, { value: "Dullness", source: "page" as const }] }, maySay: [] as Array<{ value: string; source: "page" | "pictures" }>, ...over });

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
  it("a new reading replaces a single answer saved from the brand KB, found again or not (final review 5)", () => {
    const old = detailsFromRead(read());
    old.fixed.key_ingredient = { value: "Ceramides", source: "brand_kb", found: "Ceramides" };
    old.fixed.where_to_buy = { value: "Our own shop", source: "brand_kb", found: "Our own shop" };
    old.fixed.routine_step = { value: "Mine", source: "you", found: "" };
    const d = mergeReading(old, read({ fixed: { key_ingredient: { value: "Kojic acid", source: "page" } } }));
    expect(d.fixed.key_ingredient).toEqual({ value: "Kojic acid", source: "page", found: "Kojic acid" });
    expect(d.fixed.where_to_buy).toBeUndefined();
    expect(d.fixed.routine_step.value).toBe("Mine");
    expect(d.fixed.what_it_is.source).toBe("pictures"); // an answer the last reading found stays when this one does not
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
      { key: "product_type", name: "Product type", hint: "", changes: false, suggest: false },
      { key: "what_it_is", name: "What it is", hint: "", changes: false, suggest: false },
      { key: "new_field", name: "Shelf life", hint: "", changes: false, suggest: false },
      { key: "concern", name: "Concern", hint: "", changes: true, suggest: false },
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
        fixed: { what_it_is: { value: `  ${"a".repeat(1200)}  `, source: "pictures" as const, found: "  f  " } },
        variable: {
          concern: { values: [{ value: "  ", source: "you" as const }, { value: "b".repeat(400), source: "you" as const }, ...many], removed: [" gone ", "  "] },
        },
      };
      const out = detailsForCategory(d, skinFields);
      expect(out.fixed.what_it_is.value).toHaveLength(LIMITS.keptLine);
      expect(out.fixed.what_it_is.found).toBe("f");
      expect(out.variable.concern.values).toHaveLength(LIMITS.values);
      expect(out.variable.concern.values[0].value).toHaveLength(LIMITS.keptValue);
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

describe("answers follow the category's ticks", () => {
  const old = { fixed: { routine_step: { value: "Night, last", source: "you" as const, found: "" } },
    variable: { visible_on_camera: { values: [{ value: "Rich cream", source: "pictures" as const }, { value: "Dewy finish", source: "you" as const }], removed: ["Shine"] },
                skin_type: { values: [{ value: "Dry", source: "pictures" as const }], removed: [] } },
    own: { name: false, productType: false }, maySay: { values: [], removed: [] } };
  it("a list answer to a detail that now takes one line opens as one line, nothing lost", () => {
    expect(answerAsLine(old, "visible_on_camera")).toEqual({ value: "Rich cream, Dewy finish", source: "you", found: "" });
    const { fixed, variable } = detailsForFields(old, skinFields);
    expect(fixed.find((r) => r.field.key === "visible_on_camera")?.answer.value).toBe("Rich cream, Dewy finish");
    expect(variable.map((r) => r.field.key)).toEqual(["concern", "moment_of_use", "who"]);
  });
  it("loses nothing when a detail's tick changes: a full list becomes one whole line, a full line one whole value", () => {
    const twelve = Array.from({ length: LIMITS.values }, (_, i) => ({ value: `${i}`.padEnd(LIMITS.value, "v"), source: "you" as const }));
    const line = answerAsLine({ ...old, fixed: {}, variable: { x: { values: twelve, removed: [] } } }, "x").value;
    expect(line).toBe(twelve.map((v) => v.value).join(", "));
    expect(line.length).toBe(LIMITS.keptLine);
    const long = "w".repeat(LIMITS.fixed);
    expect(answerAsList({ ...old, variable: {}, fixed: { x: { value: long, source: "you", found: "" } } }, "x").values).toEqual([{ value: long, source: "you" }]);
    // and saving keeps them whole, in either direction
    const fields = (changes: boolean) => [{ key: "x", name: "X", hint: "", changes, suggest: false }];
    expect(detailsForCategory({ ...old, fixed: {}, variable: { x: { values: twelve, removed: [] } } }, fields(false)).fixed.x.value).toBe(line);
    expect(detailsForCategory({ ...old, variable: {}, fixed: { x: { value: long, source: "you", found: "" } } }, fields(true)).variable.x.values[0].value).toBe(long);
  });
  it("what a person types is still held to the shorter limits", () => {
    expect(setFixed(old, "x", "a".repeat(999)).fixed.x.value).toHaveLength(LIMITS.fixed);
    expect(addValue(old, "x", "a".repeat(999)).variable.x.values[0].value).toHaveLength(LIMITS.value);
  });
  it("keeps the source when every joined value shares it", () => {
    expect(answerAsLine({ ...old, variable: { x: { values: [{ value: "a", source: "pictures" as const }, { value: "b", source: "pictures" as const }], removed: [] } } }, "x").source).toBe("pictures");
  });
  it("a stored line always wins over a stored list for the same detail", () => {
    const d = { ...old, fixed: { x: { value: "L", source: "you" as const, found: "" } }, variable: { x: { values: [{ value: "a", source: "you" as const }], removed: [] } } };
    expect(answerAsLine(d, "x").value).toBe("L");
  });
  it("a one-line answer to a detail that now takes a list opens as one value", () => {
    expect(answerAsList({ ...old, fixed: { who: { value: "New mothers", source: "brand_kb" as const, found: "New mothers" } } }, "who"))
      .toEqual({ values: [{ value: "New mothers", source: "brand_kb" }], removed: [] });
  });
  it("does not show the two removed details", () => {
    const laid = detailsForFields(old, skinFields);
    const keys = [...laid.fixed, ...laid.variable].map((r) => r.field.key);
    expect(keys).not.toContain("skin_type"); expect(keys).not.toContain("routine_step");
  });
  it("on save, writes each answer to its detail's own group and carries removed details over from what is stored", () => {
    const saved = detailsForCategory(old, skinFields, old);
    expect(saved.fixed.visible_on_camera.value).toBe("Rich cream, Dewy finish");
    expect(saved.variable.visible_on_camera).toBeUndefined();
    expect(saved.variable.skin_type).toEqual(old.variable.skin_type);
    expect(saved.fixed.routine_step).toEqual(old.fixed.routine_step);
  });
  it("never takes a removed detail's answer from the browser", () => {
    const sent = { ...emptyDetails(), variable: { skin_type: { values: [{ value: "Injected", source: "you" as const }], removed: [] } } };
    expect(detailsForCategory(sent, skinFields, emptyDetails()).variable.skin_type).toBeUndefined();
    expect(detailsForCategory(sent, skinFields).variable.skin_type).toBeUndefined();
  });
});

describe("a product's answers are converted once, when it opens", () => {
  const old = { fixed: { routine_step: { value: "Night, last", source: "you" as const, found: "" } },
    variable: { visible_on_camera: { values: [{ value: "Rich cream", source: "pictures" as const }, { value: "Dewy finish", source: "you" as const }], removed: ["Shine"] },
                skin_type: { values: [{ value: "Dry", source: "pictures" as const }], removed: [] } },
    own: { name: false, productType: false }, maySay: { values: [], removed: [] } };
  const withWho = { ...old, fixed: { ...old.fixed, who: { value: "New mothers", source: "you" as const, found: "" } } };
  it("puts each detail's answer in the group its tick names and leaves the other group out", () => {
    const n = normaliseDetails(withWho, skinFields);
    expect(n.fixed.visible_on_camera.value).toBe("Rich cream, Dewy finish");
    expect(n.variable.visible_on_camera).toBeUndefined();
    expect(n.variable.skin_type).toEqual(old.variable.skin_type);
    expect(n.fixed.routine_step).toEqual(old.fixed.routine_step);
    expect(n.variable.who).toEqual({ values: [{ value: "New mothers", source: "you" }], removed: [] });
    expect(n.fixed.who).toBeUndefined();
    expect(n.own).toEqual(old.own);
  });
  it("gives the same result run twice", () => {
    const once = normaliseDetails(withWho, skinFields);
    expect(normaliseDetails(once, skinFields)).toEqual(once);
  });
  it("clearing a converted line stays cleared, shown and saved", () => {
    const d = setFixed(normaliseDetails(old, skinFields), "visible_on_camera", "");
    expect(detailsForFields(d, skinFields).fixed.find((r) => r.field.key === "visible_on_camera")?.answer.value).toBe("");
    const saved = detailsForCategory(d, skinFields, old);
    expect(saved.fixed.visible_on_camera?.value ?? "").toBe("");
    expect(saved.variable.visible_on_camera).toBeUndefined();
  });
  it("removing the only value of a converted list stays empty, shown and saved", () => {
    const d = removeValue(normaliseDetails(withWho, skinFields), "who", "New mothers");
    expect(detailsForFields(d, skinFields).variable.find((r) => r.field.key === "who")?.answer.values).toEqual([]);
    const saved = detailsForCategory(d, skinFields, withWho);
    expect(saved.variable.who?.values ?? []).toEqual([]);
    expect(saved.fixed.who).toBeUndefined();
  });
  it("adds to and removes from a converted list", () => {
    const n = normaliseDetails(withWho, skinFields);
    const added = addValue(n, "who", "Teenagers");
    expect(added.variable.who.values.map((v) => v.value)).toEqual(["New mothers", "Teenagers"]);
    expect(removeValue(added, "who", "New mothers").variable.who.values.map((v) => v.value)).toEqual(["Teenagers"]);
  });
  it("a new reading keeps the person's converted answers", () => {
    const r = read({ fixed: { visible_on_camera: { value: "Tube", source: "pictures" as const } },
      variable: { who: [{ value: "Students", source: "pictures" as const }] } });
    const d = mergeReading(withWho, r, skinFields);
    expect(d.fixed.visible_on_camera).toEqual({ value: "Rich cream, Dewy finish", source: "you", found: "Tube" });
    expect(d.variable.who.values).toContainEqual({ value: "New mothers", source: "you" });
    expect(d.fixed.who).toBeUndefined();
  });
});

describe("suggestions and claims (D683, D684)", () => {
  type Values = VariableAnswer["values"];
  const row = (values: Values, removed: string[] = []) => ({ ...emptyDetails(), variable: { who: { values, removed } } });
  const reading = (who: Array<{ value: string; source: ReadSource }>, maySay: Array<{ value: string; source: "page" | "pictures" }> = []) =>
    read({ fixed: {}, variable: { who }, maySay });
  const names = (d: ReturnType<typeof emptyDetails>) => d.variable.who.values.map((v) => v.value);
  const sug = (value: string) => ({ value, source: "suggested" as const });
  const page = (value: string) => ({ value, source: "page" as const });

  it("knows a detail a person has touched", () => {
    expect(touched({ values: [sug("A student")], removed: [] })).toBe(false);
    expect(touched({ values: [{ value: "Mine", source: "you" }], removed: [] })).toBe(true);
    expect(touched({ values: [], removed: ["Busy mums"] })).toBe(true);
  });
  it("tops an untouched detail up to three: what was found, then the suggestions already there, then new ones", () => {
    const d = mergeReading(row([sug("A student")]), reading([page("Dull skin"), sug("A new mum"), sug("A runner")]));
    expect(names(d)).toEqual(["Dull skin", "A student", "A new mum"]);
    expect(d.variable.who.values.map((v) => v.source)).toEqual(["page", "suggested", "suggested"]);
  });
  it("adds no suggestion to a detail the person removed from, however it is worded", () => {
    expect(names(mergeReading(row([], ["Busy mums"]), reading([sug("Working mothers")])))).toEqual([]);
  });
  it("adds no suggestion to a detail the person added to, and still adds what the page says", () => {
    const d = mergeReading(row([{ value: "Night-shift nurses", source: "you" }]), reading([page("Dull skin"), sug("A runner")]));
    expect(names(d)).toEqual(["Dull skin", "Night-shift nurses"]);
  });
  it("keeps a suggestion the person left in a detail they touched", () => {
    const d = mergeReading(row([sug("A student"), { value: "Mine", source: "you" }]), reading([sug("A runner")]));
    expect(names(d)).toEqual(["A student", "Mine"]);
  });
  it("suggests nothing when the sources already give three", () => {
    const d = mergeReading(row([]), reading([page("One"), page("Two"), page("Three"), sug("A runner")]));
    expect(names(d)).toEqual(["One", "Two", "Three"]);
  });
  it("a first reading carries its claims, and a later one merges them like a list", () => {
    let d = detailsFromRead(reading([], [page("Targets dark spots"), { value: "Dermatologically tested", source: "pictures" }]));
    expect(d.maySay.values).toEqual([page("Targets dark spots"), { value: "Dermatologically tested", source: "pictures" }]);
    d = removeClaim(d, "Targets dark spots");
    d = addClaim(d, "Made in India");
    d = mergeReading(d, reading([], [page("targets dark spots"), page("Brightens skin")]));
    expect(d.maySay.values.map((v) => v.value)).toEqual(["Brightens skin", "Made in India"]);
    expect(d.maySay.removed).toEqual(["Targets dark spots"]);
  });
  it("a claim is cut to 160 characters, never repeated, and the list stops at 12", () => {
    let d = addClaim(emptyDetails(), "x".repeat(200));
    expect(d.maySay.values[0]).toEqual({ value: "x".repeat(LIMITS.claim), source: "you" });
    expect(addClaim(addClaim(emptyDetails(), "Same"), " same ").maySay.values).toHaveLength(1);
    for (let i = 0; i < 20; i++) d = addClaim(d, `claim ${i}`);
    expect(d.maySay.values).toHaveLength(LIMITS.claims);
    expect(addClaim(emptyDetails(), "  ")).toEqual(emptyDetails());
  });
  it("keeps the claims when the answers are reduced to the category's details, trimmed and inside the limits", () => {
    const sent = { ...emptyDetails(), maySay: { values: [{ value: `  ${"y".repeat(200)} `, source: "page" as const }, { value: " ", source: "you" as const }], removed: [" gone ", ""] } };
    expect(detailsForCategory(sent, skinFields).maySay).toEqual({ values: [{ value: "y".repeat(LIMITS.claim), source: "page" }], removed: ["gone"] });
  });
});
