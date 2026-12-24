import { describe, it, expect, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { ConceptPinInput } from "../templates/concept-pin-input";
import { PULL_NOT_A_PIN } from "@/lib/templates/constants";
import { pinLinkProblem, submitPinLink } from "@/lib/templates/pull/view";

// The suite has no DOM, so typing into the box is not simulated: the decision it makes on Get the
// video is the pure submitPinLink, tested here, and the box's markup is rendered.
describe("sending a pin link", () => {
  it("sends a pin link, trimmed", () => {
    const onLink = vi.fn();
    expect(submitPinLink("  https://in.pinterest.com/pin/1/ ", onLink)).toBeNull();
    expect(onLink).toHaveBeenCalledWith("https://in.pinterest.com/pin/1/");
  });
  it("says so when the text is not one, and sends nothing", () => {
    const onLink = vi.fn();
    expect(submitPinLink("hello", onLink)).toBe(PULL_NOT_A_PIN);
    expect(submitPinLink("", onLink)).toBe(PULL_NOT_A_PIN);
    expect(submitPinLink("http://pinterest.com/pin/1/", onLink)).toBe(PULL_NOT_A_PIN);
    expect(onLink).not.toHaveBeenCalled();
  });
  it("pinLinkProblem judges the text alone", () => {
    expect(pinLinkProblem("https://pin.it/abc")).toBeNull();
    expect(pinLinkProblem("https://example.com/pin/1/")).toBe(PULL_NOT_A_PIN);
  });
});

describe("ConceptPinInput", () => {
  it("is a box with the pin placeholder and a Get the video button", () => {
    const html = renderToStaticMarkup(<ConceptPinInput busy={false} onLink={() => {}} />);
    expect(html).toContain('placeholder="https://pinterest.com/pin/…"');
    expect(html).toContain("Or paste a link to a Pinterest pin");
    expect(html).toContain("Get the video");
    expect(html).not.toContain(PULL_NOT_A_PIN); // no complaint before anything is sent
    expect(html).not.toContain('disabled=""');
  });
  it("is off while a video is being got", () => {
    expect(renderToStaticMarkup(<ConceptPinInput busy onLink={() => {}} />)).toContain('disabled=""');
  });
});
