import { describe, expect, it } from "vitest";
import { canvasOpening, openingParts } from "../opening";

describe("canvasOpening", () => {
  it("names and links the script the canvas was made from", () => {
    expect(canvasOpening({ id: "sc1", title: "Chai at dawn" }, "acme")).toBe(
      "This canvas was made from [“Chai at dawn”](/clients/acme/scripts/sc1). Ask me to change a shot's action or a prompt, add or connect nodes, split the script into shots, or start an image for a shot.",
    );
  });
  it("is the same sentence without its first clause when there is no script", () => {
    expect(canvasOpening(null, "acme")).toBe(
      "Ask me to change a shot's action or a prompt, add or connect nodes, split the script into shots, or start an image for a shot.",
    );
  });
});

describe("openingParts", () => {
  it("splits the script's link out of the opening, for the panel to draw as a link", () => {
    expect(openingParts(canvasOpening({ id: "sc1", title: "Chai at dawn" }, "acme"))).toEqual({
      before: "This canvas was made from ",
      link: { label: "“Chai at dawn”", href: "/clients/acme/scripts/sc1" },
      after: ". Ask me to change a shot's action or a prompt, add or connect nodes, split the script into shots, or start an image for a shot.",
    });
  });
  it("is the whole line with no link when there is no script", () => {
    const line = canvasOpening(null, "acme");
    expect(openingParts(line)).toEqual({ before: line, link: null, after: "" });
  });
  it("only links within the app", () => {
    expect(openingParts("See [this](https://evil.example).").link).toBeNull();
  });
});
