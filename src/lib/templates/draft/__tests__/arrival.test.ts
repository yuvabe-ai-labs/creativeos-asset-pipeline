import { describe, expect, it } from "vitest";
import { draftLandsAtOnce, emptyConceptForm, showsDraftCard } from "../view";

const CAT = "11111111-1111-4111-8111-111111111111";
const empty = emptyConceptForm(CAT);
const typed = { ...empty, name: "Night routine", idea: "Typed by hand" };

describe("draftLandsAtOnce: a finished draft never replaces work nobody agreed to lose", () => {
  it("lands when this page asked for it and the form is as it was then", () => {
    expect(draftLandsAtOnce({ form: empty, startedFrom: empty, baseline: empty, isNew: true })).toBe(true);
  });
  it("ignores the video, which is set as the reading starts", () => {
    expect(draftLandsAtOnce({ form: { ...empty, clipUrl: "https://x/clip.mp4" }, startedFrom: empty, baseline: empty, isNew: true })).toBe(true);
  });
  it("ignores the pulled video's source too, which is set with the video before the reading starts", () => {
    const S = { url: "https://in.pinterest.com/pin/1/", by: "a", title: "t", description: "d" };
    const U = "https://x/clip.mp4";
    const pulled = { ...empty, clipUrl: U, source: S };
    expect(draftLandsAtOnce({ form: pulled, startedFrom: pulled, baseline: empty, isNew: true })).toBe(true);
    expect(draftLandsAtOnce({ form: pulled, startedFrom: null, baseline: empty, isNew: true })).toBe(true); // after a reload
    expect(draftLandsAtOnce({ form: { ...pulled, name: "typed" }, startedFrom: pulled, baseline: empty, isNew: true })).toBe(false);
  });
  it("is offered when the form was filled in by hand while the video was being read", () => {
    expect(draftLandsAtOnce({ form: typed, startedFrom: empty, baseline: empty, isNew: true })).toBe(false);
  });
  it("lands on a new concept's page opened again, while its form is untouched", () => {
    expect(draftLandsAtOnce({ form: empty, startedFrom: null, baseline: empty, isNew: true })).toBe(true);
  });
  it("is offered on a saved concept's page that did not ask for it (an old ?job= address)", () => {
    const saved = { ...typed, id: "22222222-2222-4222-8222-222222222222" };
    expect(draftLandsAtOnce({ form: saved, startedFrom: null, baseline: saved, isNew: false })).toBe(false);
  });
  it("is offered on a new concept's page opened again once the form has been typed in", () => {
    expect(draftLandsAtOnce({ form: typed, startedFrom: null, baseline: empty, isNew: true })).toBe(false);
  });
});

describe("showsDraftCard", () => {
  const base = { hasLines: true, drafted: false, formShown: false, failed: false };
  it("shows while a first reading runs", () => expect(showsDraftCard(base)).toBe(true));
  it("hides once a draft is in the form", () => expect(showsDraftCard({ ...base, drafted: true, formShown: true })).toBe(false));
  it("shows a failed Draft again over an earlier draft, so the failure is never silent", () =>
    expect(showsDraftCard({ ...base, drafted: true, formShown: true, failed: true })).toBe(true));
  it("hides with nothing to say", () => expect(showsDraftCard({ ...base, hasLines: false, failed: true })).toBe(false));
});
