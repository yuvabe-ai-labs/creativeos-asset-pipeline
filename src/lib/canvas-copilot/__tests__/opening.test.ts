import { describe, expect, it } from "vitest";
import { canvasOpening } from "../opening";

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
