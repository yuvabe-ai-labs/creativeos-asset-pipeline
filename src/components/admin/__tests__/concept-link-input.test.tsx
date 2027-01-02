import { describe, it, expect, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { ConceptLinkInput } from "../templates/concept-link-input";
import { PULL_NOT_A_LINK } from "@/lib/templates/constants";
import { linkProblem, linkPullInput, submitLink } from "@/lib/templates/pull/view";

// The suite has no DOM, so typing into the box is not simulated: the decision it makes on Get the
// video is the pure submitLink, tested here, and the box's markup is rendered.
describe("sending a link", () => {
  it("sends a pin link, trimmed", () => {
    const onLink = vi.fn();
    expect(submitLink("  https://in.pinterest.com/pin/1/ ", onLink)).toBeNull();
    expect(onLink).toHaveBeenCalledWith("https://in.pinterest.com/pin/1/");
  });
  it("says so when the text is not one, and sends nothing", () => {
    const onLink = vi.fn();
    expect(submitLink("hello", onLink)).toBe(PULL_NOT_A_LINK);
    expect(submitLink("", onLink)).toBe(PULL_NOT_A_LINK);
    expect(submitLink("http://pinterest.com/pin/1/", onLink)).toBe(PULL_NOT_A_LINK);
    expect(onLink).not.toHaveBeenCalled();
  });
  it("sends an Instagram reel link, trimmed", () => {
    const onLink = vi.fn();
    expect(submitLink(" https://www.instagram.com/reel/DZF-BbBxWJl/?igsh=abc ", onLink)).toBeNull();
    expect(onLink).toHaveBeenCalledWith("https://www.instagram.com/reel/DZF-BbBxWJl/?igsh=abc");
  });
  it("linkProblem judges the text alone", () => {
    expect(linkProblem("https://pin.it/abc")).toBeNull();
    expect(linkProblem("https://instagram.com/p/DdyZlJYhx-6/")).toBeNull();
    expect(linkProblem("https://example.com/pin/1/")).toBe(PULL_NOT_A_LINK);
    expect(linkProblem("https://www.instagram.com/some.brand/")).toBe(PULL_NOT_A_LINK);
  });
  it("linkPullInput asks for a pin's video or a reel's, the reel by its own address", () => {
    expect(linkPullInput(" https://in.pinterest.com/pin/1/ ")).toEqual({ pinUrl: "https://in.pinterest.com/pin/1/" });
    expect(linkPullInput("https://instagram.com/some.brand/reel/DZF-BbBxWJl/?igsh=abc")).toEqual({ instagramUrl: "https://www.instagram.com/reel/DZF-BbBxWJl/" });
    expect(linkPullInput("hello")).toBeNull();
  });
});

describe("ConceptLinkInput", () => {
  it("is a box with the link placeholder and a Get the video button", () => {
    const html = renderToStaticMarkup(<ConceptLinkInput busy={false} onLink={() => {}} />);
    expect(html).toContain('placeholder="https://pinterest.com/pin/… or https://instagram.com/reel/…"');
    expect(html).toContain("Or paste a link to a Pinterest pin or an Instagram reel");
    expect(html).toContain("Get the video");
    expect(html).not.toContain(PULL_NOT_A_LINK); // no complaint before anything is sent
    expect(html).not.toContain('disabled=""');
  });
  it("is off while a video is being got", () => {
    expect(renderToStaticMarkup(<ConceptLinkInput busy onLink={() => {}} />)).toContain('disabled=""');
  });
});
