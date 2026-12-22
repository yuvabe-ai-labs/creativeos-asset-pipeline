import { describe, expect, it } from "vitest";
import { emptyDetails, neededForIdeas } from "../answers";
import { needsAnswer } from "../constants";
import { prepareProductForm } from "../prepare";
import type { ProductDetails, ProductForm } from "../schema";
import { skinCategory } from "./fixtures";

const list = (...values: string[]) => ({ values: values.map((value) => ({ value, source: "you" as const })), removed: [] });
const details = (variable: ProductDetails["variable"]): ProductDetails => ({ ...emptyDetails(), variable });
const form = (d: ProductDetails): ProductForm => ({
  categoryId: skinCategory.id, name: "Gentle cleanser", productType: "Face wash", pictures: [{ url: "https://storage.example/p.jpg" }], details: d, page: null,
});
const all = details({ concern: list("Dry skin"), moment_of_use: list("Morning"), who: list("Sensitive skin") });

describe("what ideas need of a product", () => {
  it("names every detail that changes between ideas and has no answer, in the category's order", () => {
    expect(neededForIdeas(details({ concern: list("Dry skin") }), skinCategory.fields).map((f) => f.name)).toEqual(["Moment of use", "Who"]);
    expect(neededForIdeas(all, skinCategory.fields)).toEqual([]);
  });
  it("a value the person removed does not count as an answer", () => {
    const removed = details({ ...all.variable, who: { values: [], removed: ["Sensitive skin"] } });
    expect(neededForIdeas(removed, skinCategory.fields).map((f) => f.name)).toEqual(["Who"]);
  });
  it("a product is not saved without them, and the sentence names the first one missing", () => {
    expect(prepareProductForm(form(details({ concern: list("Dry skin") })), skinCategory)).toEqual({ ok: false, error: needsAnswer("Moment of use") });
    expect(needsAnswer("Moment of use")).toBe("Add at least one answer to Moment of use.");
    expect(prepareProductForm(form(all), skinCategory).ok).toBe(true);
  });
});
