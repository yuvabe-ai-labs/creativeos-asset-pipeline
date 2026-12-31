import { describe, expect, it } from "vitest";
import { READ_FAILED } from "../../constants";
import { detailsFromRead, emptyDetails } from "../../answers";
import type { ClientProduct, ProductRead } from "../../schema";
import type { ReadStatus } from "../types";
import { readSteps } from "../../constants";
import { applyReading, emptyProductForm, formFromProduct, isReadingLive, pictureProblem, readingLandsAtOnce, readingLines, unsupportedLine } from "../view";

type Supported = Extract<ProductRead, { supported: true }>;
const status = (over: Partial<ReadStatus>): ReadStatus => ({ status: "running", phase: null, error: null, read: null, pictures: [], hasPage: false, ...over });
const read: Supported = {
  supported: true, categoryId: "skin", name: "Glow Serum", productType: "Serum",
  fixed: { claim: { value: "Brightens", source: "pictures" } },
  variable: { concerns: [{ value: "Dull skin", source: "page" }] }, maySay: [],
};
const CAT = { id: "skin", name: "Skin" };
const typed = { ...emptyProductForm(), name: "Typed", pictures: [{ url: "https://x/a.jpg" }] };

describe("readingLines", () => {
  it("shows finished steps and the one that is running", () => {
    expect(readingLines(status({ phase: "Working out the category…" }), false)).toEqual([
      { text: "Looked at the pictures", state: "done" }, { text: "Working out the category…", state: "running" }]);
    expect(readingLines(status({ phase: "Working out the category…", hasPage: true }), false).map((l) => l.text))
      .toEqual(["Looked at the pictures", "Read the product page", "Working out the category…"]);
    expect(readSteps(false).map((s) => s.now)).toEqual(["Looking at the pictures…", "Working out the category…", "Filling in the details…"]);
    expect(readSteps(true).map((s) => s.now)).toEqual(["Looking at the pictures…", "Reading the product page…", "Working out the category…", "Filling in the details…"]);
    expect(readingLines(undefined, true)).toEqual([{ text: "Starting…", state: "running" }]);
    expect(readingLines(status({ phase: "Looking at the pictures…" }), true)).toEqual([{ text: "Starting…", state: "running" }]);
  });
  it("shows one sentence for a failure, and none of the steps", () => {
    expect(readingLines(status({ status: "failed", phase: "Filling in the details…" }), false)).toEqual([{ text: READ_FAILED, state: "failed" }]);
    expect(readingLines(status({ status: "failed", error: "Too dark." }), false)).toEqual([{ text: "Too dark.", state: "failed" }]);
  });
  it("says details are filled in, or nothing when the product is not supported", () => {
    expect(readingLines(status({ status: "succeeded", read }), false)).toEqual([{ text: "Details filled in. Check them.", state: "done" }]);
    expect(readingLines(status({ status: "succeeded", read: { supported: false, categories: ["Skin"] } }), false)).toEqual([]);
  });
  it("shows a phase that is no step on its own", () => {
    expect(readingLines(status({ status: "queued", phase: "Queued…" }), false)).toEqual([{ text: "Queued…", state: "running" }]);
    expect(readingLines(status({ phase: null }), false)).toEqual([{ text: "Starting…", state: "running" }]);
  });
});

describe("isReadingLive", () => {
  it("is live until the job ends", () => {
    expect(isReadingLive(undefined)).toBe(true);
    expect(isReadingLive(status({ status: "queued" }))).toBe(true);
    expect(isReadingLive(status({ status: "succeeded" }))).toBe(false);
    expect(isReadingLive(status({ status: "failed" }))).toBe(false);
  });
});

describe("pictureProblem", () => {
  it("refuses a file that isn't a picture, is over 10 MB, or would be a 13th", () => {
    expect(pictureProblem({ name: "a.pdf", size: 1 }, 0)).toBe("Use a jpg, png, webp or avif picture.");
    expect(pictureProblem({ name: "a.jpg", size: 11 * 1024 * 1024 }, 0)).toBe("Pictures can be up to 10 MB.");
    expect(pictureProblem({ name: "a.jpg", size: 1 }, 12)).toBe("A product can have up to 12 pictures.");
    expect(pictureProblem({ name: "a.JPG", size: 1 }, 11)).toBeNull();
    expect(pictureProblem({ name: "a.avif", size: 1 }, 0)).toBeNull();
  });
});

describe("the form", () => {
  it("starts empty", () => {
    expect(emptyProductForm()).toEqual({ categoryId: "", categoryName: "", name: "", productType: "", pictures: [], details: emptyDetails(), page: null });
  });
  it("is made from a saved product with its category's name", () => {
    const p: ClientProduct = { id: "p1", clientId: "c1", categoryId: "skin", name: "Glow", productType: "Serum", pictures: [{ url: "u" }], details: emptyDetails(), page: null };
    expect(formFromProduct(p, "Skin")).toEqual({ categoryId: "skin", categoryName: "Skin", name: "Glow", productType: "Serum", pictures: [{ url: "u" }], details: emptyDetails(), page: null });
  });
});

describe("applyReading", () => {
  it("a first reading sets the name, category, product type and details", () => {
    const next = applyReading(typed, read, CAT);
    expect(next).toEqual({ categoryId: "skin", categoryName: "Skin", name: "Glow Serum", productType: "Serum", pictures: typed.pictures, details: detailsFromRead(read), page: null });
  });
  it("a later reading keeps a name or product type the person changed, and merges the details", () => {
    const form = { ...typed, categoryId: "skin", categoryName: "Skin", name: "My name", productType: "Cream", details: { ...emptyDetails(), own: { name: true, productType: false } } };
    const next = applyReading(form, read, CAT);
    expect(next.name).toBe("My name");
    expect(next.productType).toBe("Serum");
    expect(next.details.fixed.claim.value).toBe("Brightens");
    expect(next.pictures).toBe(form.pictures);
    const keep = applyReading({ ...form, details: { ...form.details, own: { name: false, productType: true } } }, read, CAT);
    expect([keep.name, keep.productType]).toEqual(["Glow Serum", "Cream"]);
  });
  it("a reading never changes the category of a product that has one", () => {
    const form = { ...typed, categoryId: "hair", categoryName: "Hair" };
    expect(applyReading(form, read, CAT)).toBe(form);
  });
});

describe("readingLandsAtOnce", () => {
  const empty = emptyProductForm();
  it("lands when this page asked for it and the form is as it was then", () => {
    expect(readingLandsAtOnce({ form: empty, startedFrom: empty, baseline: empty, isNew: true })).toBe(true);
  });
  it("ignores the pictures, which are set as the reading starts", () => {
    expect(readingLandsAtOnce({ form: { ...empty, pictures: [{ url: "u" }] }, startedFrom: empty, baseline: empty, isNew: true })).toBe(true);
  });
  it("is offered when the form was typed in while the pictures were being read", () => {
    expect(readingLandsAtOnce({ form: typed, startedFrom: empty, baseline: empty, isNew: true })).toBe(false);
  });
  it("lands on a new product's page opened again, while its form is untouched", () => {
    expect(readingLandsAtOnce({ form: empty, startedFrom: null, baseline: empty, isNew: true })).toBe(true);
  });
  it("is offered on a saved product's page that did not ask for it", () => {
    expect(readingLandsAtOnce({ form: typed, startedFrom: null, baseline: typed, isNew: false })).toBe(false);
  });
  it("is offered on a new product's page opened again once the form has been typed in", () => {
    expect(readingLandsAtOnce({ form: typed, startedFrom: null, baseline: empty, isNew: true })).toBe(false);
  });
});

describe("unsupportedLine", () => {
  it("names the categories that are supported", () => {
    expect(unsupportedLine(["Skin"])).toBe("This kind of product isn't supported yet. Right now: Skin.");
    expect(unsupportedLine(["Skin", "Hair"])).toBe("This kind of product isn't supported yet. Right now: Skin, Hair.");
    expect(unsupportedLine(["Skin"], " ")).toBe("This kind of product isn't supported yet. Right now: Skin.");
    expect(unsupportedLine(["Skin", "Rugs"], "coffee mug")).toBe('This looks like "coffee mug", which isn\'t supported yet. Right now: Skin, Rugs.');
  });
});
