import { describe, it, expect } from "vitest";
import { PICTURES_FULL, firstGuess, landPage, ownPictures, readAgain, startsOver, togglePicture } from "../choose";

const g = (url: string) => ({ url, gallery: true });
const o = (url: string) => ({ url, gallery: false });
const offered = [g("a"), g("b"), g("c"), o("x"), o("y")];
const twelve = Array.from({ length: 12 }, (_, i) => ({ url: `p${i}` }));

describe("choosing a page's pictures", () => {
  it("ticks the gallery, in order", () => expect(firstGuess(offered, [])).toEqual([{ url: "a" }, { url: "b" }, { url: "c" }]));
  it("ticks only what fits under 12 and never touches uploads", () => {
    const ten = Array.from({ length: 10 }, (_, i) => ({ url: `up${i}` }));
    expect(firstGuess(offered, ten)).toEqual([{ url: "a" }, { url: "b" }]);
    expect(firstGuess(offered, twelve)).toEqual([]);
  });
  it("ticks nothing when the product already has one of them", () => expect(firstGuess(offered, [{ url: "b" }])).toEqual([]));
  it("ticks nothing when the page names no gallery", () => expect(firstGuess([o("x")], [])).toEqual([]));
  it("ticking adds at the end", () => expect(togglePicture([{ url: "a" }], "x")).toEqual([{ url: "a" }, { url: "x" }]));
  it("refuses a 13th, in one sentence", () => {
    expect(togglePicture(twelve, "x")).toBeNull();
    expect(PICTURES_FULL).toBe("A product holds 12 pictures.");
  });
  it("unticks, even when full", () => {
    expect(togglePicture([{ url: "a" }, { url: "b" }], "a")).toEqual([{ url: "b" }]);
    expect(togglePicture(twelve, "p0")).toHaveLength(11);
  });
  it("shows what the page did not offer as yours", () => expect(ownPictures([{ url: "a" }, { url: "up" }], offered)).toEqual([{ url: "up" }]));
});

describe("a page's pictures arriving in the form", () => {
  const read = { url: "https://shop.example/p", jobId: "j2" };
  const old = { url: "https://shop.example/old", jobId: "j1" };
  const form = (over: { page?: typeof read | null; pictures?: Array<{ url: string }> } = {}) => ({ name: "Kept", page: null, pictures: [], ...over });
  const started = { mine: true, again: false, isNew: true, hasReading: false };
  const reopened = { mine: false, again: false, isNew: true, hasReading: false };

  it("a read started here sets the page and ticks the gallery, after what is already there", () => {
    expect(landPage(form({ pictures: [{ url: "up" }] }), read, offered, started)).toEqual({ name: "Kept", page: read, pictures: [{ url: "up" }, { url: "a" }, { url: "b" }, { url: "c" }] });
  });
  it("a read started here replaces the page the form held", () => {
    expect(landPage(form({ page: old }), read, offered, started).page).toEqual(read);
  });
  it("the same link read again ticks nothing new: the pictures chosen before stay", () => {
    const before = form({ pictures: [{ url: "earlier-a" }] });
    expect(landPage(before, read, offered, { ...started, again: true })).toEqual({ ...before, page: read });
  });
  it("a new product opened again before Fill in details gets the first guess again", () => {
    expect(landPage(form(), read, offered, reopened)).toEqual({ name: "Kept", page: read, pictures: [{ url: "a" }, { url: "b" }, { url: "c" }] });
  });
  it("opened again after Fill in details changes no pictures: the reading's own are the ones chosen", () => {
    expect(landPage(form(), read, offered, { ...reopened, hasReading: true })).toEqual({ name: "Kept", page: read, pictures: [] });
  });
  it("a saved product opened again keeps its page and its pictures as they are", () => {
    const saved = form({ page: read, pictures: [{ url: "up" }] });
    expect(landPage(saved, read, offered, { ...reopened, isNew: false })).toEqual(saved);
  });
  it("a saved product opened again on another read takes that read as its page: the address names the latest Get pictures (final review 3)", () => {
    const saved = form({ page: old, pictures: [{ url: "up" }] });
    expect(landPage(saved, read, offered, { ...reopened, isNew: false })).toEqual({ ...saved, page: read });
  });
  it("a link is read again when it is the one the product holds, whatever became of the read in between (final review 4)", () => {
    expect(readAgain(old, "https://shop.example/old")).toBe(true);
    expect(readAgain(old, "https://shop.example/p")).toBe(false);
    expect(readAgain(null, "https://shop.example/p")).toBe(false);
  });
  it("never adds a picture twice", () => {
    expect(landPage(form({ pictures: [{ url: "a" }] }), read, offered, started).pictures).toEqual([{ url: "a" }]);
  });
  it("starts the screen over only for another link on a product still being added", () => {
    expect(startsOver(true, "https://shop.example/old", "https://shop.example/p")).toBe(true);
    expect(startsOver(true, "https://shop.example/p", "https://shop.example/p")).toBe(false); // the same link again
    expect(startsOver(true, null, "https://shop.example/p")).toBe(false); // the first link: uploads stay
    expect(startsOver(false, "https://shop.example/old", "https://shop.example/p")).toBe(false); // a saved product
  });
});
