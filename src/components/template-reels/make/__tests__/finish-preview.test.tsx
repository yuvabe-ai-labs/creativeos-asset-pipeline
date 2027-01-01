import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { FinishPreview, previewMessage } from "../finish-preview";

const words = [{ text: "Hi", start: 0, end: 0.3 }];

describe("the preview of a reel's captions", () => {
  const markup = renderToStaticMarkup(<FinishPreview clipUrl="https://files/clip.mp4" words={words} ranked={[0]} style="slam" look={null} />);
  it("frames the finish page itself, in preview mode", () => {
    expect(markup).toContain('src="/reel-finish/index.template.html?preview=1"');
  });
  it("has a title, and is upright", () => {
    expect(markup).toContain('title="Preview of this reel with its captions"');
    expect(markup).toContain("aspect-[9/16]");
  });
  it("hands the page the clip, the words, the ranking, the style and what was found in the clip", () => {
    const look = { cuts: [2.5], frames: [{ t: 0, found: [{ kind: "face" as const, x: 300, y: 1300, w: 480, h: 300 }] }] };
    expect(previewMessage({ clipUrl: "https://files/clip.mp4", words, ranked: [0], style: "slam", look }))
      .toEqual({ type: "reel-finish", clipUrl: "https://files/clip.mp4", words, ranked: [0], style: "slam", look });
    expect(previewMessage({ clipUrl: "https://files/clip.mp4", words, ranked: [0], style: "slam", look: null }).look).toBeNull();
  });

});
