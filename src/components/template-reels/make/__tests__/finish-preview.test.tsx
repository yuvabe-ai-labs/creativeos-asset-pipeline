import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { FinishPreview, previewMessage } from "../finish-preview";

const words = [{ text: "Hi", start: 0, end: 0.3 }];

describe("the preview of a reel's captions", () => {
  const markup = renderToStaticMarkup(<FinishPreview clipUrl="https://files/clip.mp4" words={words} ranked={[0]} style="slam" look={null} transitions={null} allowed={[]} end={null} />);
  it("frames the finish page itself, in preview mode", () => {
    expect(markup).toContain('src="/reel-finish/index.template.html?preview=1"');
  });
  it("has a title, and is upright", () => {
    expect(markup).toContain('title="Preview of this reel with its captions"');
    expect(markup).toContain("aspect-[9/16]");
  });
  it("hands the page the clip, the words, the ranking, the style and what was found in the clip", () => {
    const look = { cuts: [2.5], frames: [{ t: 0, found: [{ kind: "face" as const, x: 300, y: 1300, w: 480, h: 300 }] }] };
    expect(previewMessage({ clipUrl: "https://files/clip.mp4", words, ranked: [0], style: "slam", look, transitions: null, allowed: [], end: null }))
      .toEqual({ type: "reel-finish", clipUrl: "https://files/clip.mp4", words, ranked: [0], style: "slam", look, transitions: null, allowed: [], end: null });
    expect(previewMessage({ clipUrl: "https://files/clip.mp4", words, ranked: [0], style: "slam", look: null, transitions: null, allowed: [], end: null }).look).toBeNull();
  });
  it("hands the page the clip's kept transitions and the tiles that are on (D739)", () => {
    const transitions = { cuts: [2, 4], shots: 3, ranked: [["flash" as const], ["dip" as const]], order: [1, 0] };
    const sent = previewMessage({ clipUrl: "https://files/clip.mp4", words, ranked: [0], style: "none", look: null, transitions, allowed: ["flash", "dip"], end: null });
    expect(sent.transitions).toEqual(transitions);
    expect(sent.allowed).toEqual(["flash", "dip"]);
  });
  it("hands the page the end card (D742), and null when there is none", () => {
    const end = { kind: "card" as const, words: { line: "Kojic does the work.", button: "Shop now", where: "dermdoc.in" }, mark: "logo" as const, brandName: "DermDoc", logo: "/api/clients/c1/logo/file?v=1" };
    const inputs = { clipUrl: "https://files/clip.mp4", words, ranked: [0], style: "slam" as const, look: null, transitions: null, allowed: [] };
    expect(previewMessage({ ...inputs, end }).end).toEqual(end);
    expect(previewMessage({ ...inputs, end: null }).end).toBeNull();
  });
});
