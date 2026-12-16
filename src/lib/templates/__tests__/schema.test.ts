import { describe, it, expect } from "vitest";
import { CategoryFormSchema, ConceptFormSchema, NewCategorySchema } from "../schema";

describe("template form schemas", () => {
  it("refuses a category with no fields or two fields of the same name", () => {
    const base = { id: crypto.randomUUID(), name: "Skin", active: false, productTypes: [] };
    expect(CategoryFormSchema.safeParse({ ...base, fields: [] }).error?.issues[0].message).toBe("A category needs at least one field.");
    const twice = { ...base, fields: [{ name: "Concern", hint: "", kind: "fixed" }, { name: "concern", hint: "", kind: "variable" }] };
    expect(CategoryFormSchema.safeParse(twice).error?.issues[0].message).toBe("Two fields are called Concern. Give each its own name.");
    expect(CategoryFormSchema.safeParse({ ...base, fields: [twice.fields[0]] }).success).toBe(true);
  });
  it("refuses a concept with no beats, no variables, or a length outside 5–60 s", () => {
    const c = { id: null, categoryId: crypto.randomUUID(), name: "Night routine", idea: "Bedtime.", clipUrl: null, productTypes: [], onScreen: "person", sound: "voice", lengthSeconds: 20,
      beats: [{ label: "HOOK", shot: "Close-up", at: 0, variables: ["who"] }], variables: [{ key: "who", example: "woman 18–30" }], active: true };
    expect(ConceptFormSchema.safeParse(c).success).toBe(true);
    expect(ConceptFormSchema.safeParse({ ...c, beats: [] }).error?.issues[0].message).toBe("Add at least one beat.");
    expect(ConceptFormSchema.safeParse({ ...c, variables: [] }).error?.issues[0].message).toBe("Tick at least one variable, or every idea would be the same.");
    expect(ConceptFormSchema.safeParse({ ...c, lengthSeconds: 90 }).error?.issues[0].message).toBe("A concept runs 5 to 60 seconds.");
    expect(ConceptFormSchema.safeParse({ ...c, beats: [{ ...c.beats[0], label: "TWIST" }] }).error?.issues[0].message).toBe("Pick the beat's label from the list.");
    expect(ConceptFormSchema.safeParse({ ...c, beats: [{ ...c.beats[0], at: 3.1 }] }).success).toBe(true);
    expect(ConceptFormSchema.safeParse({ ...c, variables: [c.variables[0], c.variables[0]] }).error?.issues[0].message).toBe("A variable is listed twice.");
  });
  it("needs a name for a new category", () => {
    expect(NewCategorySchema.safeParse({ name: "  " }).error?.issues[0].message).toBe("Give the category a name.");
    expect(NewCategorySchema.parse({ name: " Hair " })).toEqual({ name: "Hair" });
  });
});
