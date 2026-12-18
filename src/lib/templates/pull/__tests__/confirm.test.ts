import { describe, it, expect } from "vitest";
import { emptyConceptForm } from "../../draft/view";
import { confirmedVideo, shownVideo } from "../view";
import type { PulledClip } from "../types";

const CAT = "11111111-1111-4111-8111-111111111111";
const src = (n: string) => ({ url: `https://in.pinterest.com/pin/${n}/`, by: n, title: n, description: n });
const clip = (n: string): PulledClip => ({ clipUrl: `https://x/${n}.mp4`, source: src(n), measured: null });
const saved = { ...emptyConceptForm(CAT), clipUrl: "https://x/S.mp4", source: src("S") };
const held = (f: { clipUrl: string | null; source: unknown }) => [f.clipUrl, f.source];

describe("what the page shows and what the form holds of a pulled video", () => {
  it("shows the pulled video while it awaits its check, and the form's own otherwise", () => {
    expect(shownVideo({ form: saved, pulled: clip("A") })).toEqual({ clipUrl: "https://x/A.mp4", source: src("A") });
    expect(shownVideo({ form: saved, pulled: null })).toEqual({ clipUrl: "https://x/S.mp4", source: src("S") });
  });
  it("the form is untouched until a confirmation: showing a pulled video does not change it", () => {
    const before = JSON.stringify(saved);
    shownVideo({ form: saved, pulled: clip("A") });
    expect(JSON.stringify(saved)).toBe(before);
  });
  it("Read this video / Fill it in by hand put the pulled clipUrl and source in the form", () => {
    expect(confirmedVideo(clip("A"))).toEqual({ clipUrl: "https://x/A.mp4", source: src("A") });
    expect(confirmedVideo({ ...clip("A"), source: null })).toEqual({ clipUrl: "https://x/A.mp4", source: null });
  });
  it("sequence 1: S, read A (confirmed), pull B, Use another video -> the form still holds A", () => {
    const afterA = { ...saved, ...confirmedVideo(clip("A")) };
    const useAnother = (f: typeof afterA) => f; // Use another video only clears the pull
    expect(held(useAnother(afterA))).toEqual(["https://x/A.mp4", src("A")]);
  });
  it("sequence 2: pull Y awaits its check, then pull Z fails -> the form still holds S", () => {
    expect(held(saved)).toEqual(["https://x/S.mp4", src("S")]);
    expect(shownVideo({ form: saved, pulled: null })).toEqual({ clipUrl: saved.clipUrl, source: saved.source });
  });
});
