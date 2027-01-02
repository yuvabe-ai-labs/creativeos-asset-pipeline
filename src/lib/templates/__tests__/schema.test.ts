import { describe, it, expect } from "vitest";
import { CategoryFormSchema, ConceptFormSchema, NewCategorySchema } from "../schema";
import { nightRoutine, skinFields, skinRules, SKIN_ID } from "./fixtures";

// A saved concept as its form: the schema drops the concept's `sort`, which the form does not have.
const conceptForm = { ...nightRoutine, id: null as string | null, clipUrl: "https://example.com/clip.mp4" };

describe("template form schemas", () => {
  it("refuses a category with no details or two details of the same name", () => {
    const base = { id: SKIN_ID, name: "Skin", active: false, productTypes: [], rules: [] };
    expect(CategoryFormSchema.safeParse({ ...base, fields: [] }).error?.issues[0].message).toBe("A category needs at least one detail.");
    const twice = { ...base, fields: [{ name: "Concern", hint: "", changes: false }, { name: "concern", hint: "", changes: true }] };
    expect(CategoryFormSchema.safeParse(twice).error?.issues[0].message).toBe("Two details are called Concern. Give each its own name.");
    expect(CategoryFormSchema.safeParse({ ...base, fields: [{ name: "", hint: "", changes: false }] }).error?.issues[0].message).toBe("Every detail needs a name.");
    expect(CategoryFormSchema.safeParse({ ...base, fields: [twice.fields[0]] }).success).toBe(true);
  });
  it("a category form takes details with a tick, and rules", () => {
    const ok = CategoryFormSchema.safeParse({ id: SKIN_ID, name: "Skin", active: false, productTypes: [], fields: skinFields, rules: skinRules });
    expect(ok.success).toBe(true);
  });
  it("refuses an empty rule", () => {
    const r = CategoryFormSchema.safeParse({ id: SKIN_ID, name: "Skin", active: false, productTypes: [], fields: skinFields, rules: ["  "] });
    expect(r.error?.issues[0].message).toBe("A rule can't be empty. Write it or remove it.");
  });
  it("takes a full concept, and refuses no beats or a length outside 5–60 s", () => {
    expect(ConceptFormSchema.safeParse(conceptForm).success).toBe(true);
    expect(ConceptFormSchema.safeParse({ ...conceptForm, beats: [] }).error?.issues[0].message).toBe("Add at least one shot.");
    expect(ConceptFormSchema.safeParse({ ...conceptForm, lengthSeconds: 90 }).error?.issues[0].message).toBe("A concept runs 5 to 60 seconds.");
    expect(ConceptFormSchema.safeParse({ ...conceptForm, beats: [{ ...nightRoutine.beats[0], label: "TWIST" }] }).error?.issues[0].message).toBe("Pick the beat's label from the list.");
    expect(ConceptFormSchema.safeParse({ ...conceptForm, beats: [{ ...nightRoutine.beats[0], at: 3.1 }] }).success).toBe(true);
  });
  it("a concept can be saved with the filmed-again row empty", () => {
    const beats = nightRoutine.beats.map((b) => ({ ...b, framing: "", movement: "", product: "", sample: "" }));
    expect(ConceptFormSchema.safeParse({ ...conceptForm, beats }).success).toBe(true);
  });
  it("saves a concept whose shots have no What happens line, and refuses one over 600 characters", () => {
    const old = nightRoutine.beats.map((b) => { const { happens: _gone, ...rest } = b as typeof b & { happens?: string }; return rest; });
    const saved = ConceptFormSchema.safeParse({ ...conceptForm, beats: old });
    expect(saved.success && saved.data.beats.map((b) => b.happens)).toEqual(["", ""]);
    const long = ConceptFormSchema.safeParse({ ...conceptForm, beats: [{ ...nightRoutine.beats[0], happens: "x".repeat(601) }] });
    expect(long.success).toBe(false);
    expect(long.error?.issues[0].message).toBe("Keep it under 600 characters.");
  });
  it("names the shot that has no job", () => {
    const beats = [nightRoutine.beats[0], { ...nightRoutine.beats[1], job: " " }];
    expect(ConceptFormSchema.safeParse({ ...conceptForm, beats }).error?.issues[0].message).toBe("Shot 2 needs its job.");
  });
  it("names the shot with an empty kept cell", () => {
    const beats = [{ ...nightRoutine.beats[0], light: "" }, nightRoutine.beats[1]];
    expect(ConceptFormSchema.safeParse({ ...conceptForm, beats }).error?.issues[0].message)
      .toBe("Shot 1 needs how it begins, its camera and its light.");
  });
  it("refuses a concept with no video", () => {
    expect(ConceptFormSchema.safeParse({ ...conceptForm, clipUrl: null }).error?.issues[0].message).toBe("Add the concept's video before saving.");
  });
  it("takes a source of four strings or null", () => {
    const source = { url: "https://x.test", by: "someone", title: "t", description: "d" };
    expect(ConceptFormSchema.safeParse({ ...conceptForm, source }).success).toBe(true);
    expect(ConceptFormSchema.safeParse({ ...conceptForm, source: { url: "u" } }).success).toBe(false);
  });
  it("needs a name for a new category", () => {
    expect(NewCategorySchema.safeParse({ name: "  " }).error?.issues[0].message).toBe("Give the category a name.");
    expect(NewCategorySchema.parse({ name: " Hair " })).toEqual({ name: "Hair" });
  });
});
