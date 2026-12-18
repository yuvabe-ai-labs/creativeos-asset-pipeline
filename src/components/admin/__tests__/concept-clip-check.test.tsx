import { describe, it, expect, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { ConceptClipCheck } from "../templates/concept-clip-check";
import { pulledFacts } from "@/lib/templates/pull/view";
import type { PulledClip } from "@/lib/templates/pull/types";
import { findAll, textOf } from "./element-tree";

const pin: PulledClip = {
  clipUrl: "https://storage.example/pulled.mp4",
  source: { url: "https://in.pinterest.com/pin/1/", by: "RMS_Studiozz", title: "Night routine", description: "Glow tips" },
  measured: { lengthSeconds: 12, cuts: [3, 6] },
};
const upload: PulledClip = { clipUrl: pin.clipUrl, source: null, measured: { lengthSeconds: 12, cuts: [] } };
const text = (html: string) => html.replace(/<[^>]*>/g, "|");
const props = { busy: false, onRead: () => {}, onAnother: () => {} };

describe("ConceptClipCheck", () => {
  it("asks whether this is the right video and lists what the app got", () => {
    const html = renderToStaticMarkup(<ConceptClipCheck pulled={pin} {...props} />);
    expect(html).toContain("Is this the right video?");
    expect(html).toContain("Play it on the left. This is what the app got. Nothing has been read yet.");
    for (const f of pulledFacts(pin)) { expect(html).toContain(f.label); expect(html).toContain(f.value); }
    expect(html.split("Not used").length - 1).toBe(2); // Title and Description only
    expect(text(html)).toMatch(/Title\|[^]*?Not used[^]*?Description\|[^]*?Not used/);
    expect(html).toContain("The app reads only the video, so the concept never takes the sample&#x27;s brand or claims.");
  });

  it("reads only when asked", () => {
    const onRead = vi.fn(); const onAnother = vi.fn();
    const tree = ConceptClipCheck({ pulled: pin, busy: false, onRead, onAnother });
    const button = (label: string) => findAll(tree, (p) => textOf(p.children) === label)[0].props;
    expect(onRead).not.toHaveBeenCalled();
    (button("Read this video").onClick as () => void)();
    expect(onRead).toHaveBeenCalledTimes(1);
    (button("Use another video").onClick as () => void)();
    expect(onAnother).toHaveBeenCalledTimes(1);
  });

  it("does not offer reading while busy", () => {
    const tree = ConceptClipCheck({ pulled: pin, ...props, busy: true });
    expect(findAll(tree, (p) => textOf(p.children) === "Read this video")[0].props.disabled).toBe(true);
  });

  it("an uploaded video has no title, description or poster rows", () => {
    const html = renderToStaticMarkup(<ConceptClipCheck pulled={upload} {...props} />);
    for (const label of ["Title", "Description", "Posted by", "Not used"]) expect(html).not.toContain(label);
    expect(html).toContain("Length");
    expect(html).toContain("1, with no cuts");
  });
});
