import { describe, expect, it, vi } from "vitest";

const estimate = vi.hoisted(() => vi.fn());
vi.mock("@/lib/scripts/visualise/panel-inputs", () => ({ estimatePanelCredits: estimate, panelReferenceCap: () => 5 }));

import { boardsCovered, boardsCredits, NOT_ENOUGH, sketchCredits, sketchPictures, sketchReferenceCount } from "../cost";

describe("what a board costs", () => {
  it("counts the product's pictures as references, up to the model's room for them", () => {
    expect(sketchReferenceCount(12, 5)).toBe(5);
    expect(sketchReferenceCount(2, 5)).toBe(2);
  });
  it("prices one sketch as a panel: upright, with the pictures it will really be sent", () => {
    estimate.mockReturnValue(12);
    const [images, price, settings] = [{}, { id: "p" }, { id: "s" }] as never[];
    expect(sketchCredits(images, price, settings, 12)).toBe(12);
    expect(estimate).toHaveBeenCalledWith(images, price, 5, "9:16", settings);
  });
  it("adds up every shot of every board, and is unknown while a sketch's price is", () => {
    expect(boardsCredits(12, [6, 6, 7])).toBe(228);
    expect(boardsCredits(12, [])).toBe(0);
    expect(boardsCredits(null, [6])).toBeNull();
  });
  it("counts how many whole boards the credits cover, in order", () => {
    expect(boardsCovered(150, 12, [6, 6, 7])).toBe(2);
    expect(boardsCovered(228, 12, [6, 6, 7])).toBe(3);
    expect(boardsCovered(71, 12, [6, 6])).toBe(0);
    expect(boardsCovered(null, 12, [6, 6])).toBe(2);
  });
  it("says how many boards to untick", () => {
    expect(NOT_ENOUGH(2, 3)).toBe("Your credits cover 2 of 3 boards. Untick 1 to go on.");
    expect(NOT_ENOUGH(0, 2)).toBe("You don't have the credits for a board.");
  });
});

describe("what a board costs with the reel's avatar (D715)", () => {
  it("counts the avatar as one more picture a sketch is drawn from", () => {
    expect(sketchPictures(2, true)).toBe(3);
    expect(sketchPictures(2, false)).toBe(2);
  });
  it("adds the avatar once for each board, and is unknown while its price is", () => {
    expect(boardsCredits(12, [6, 6], 30)).toBe(204);
    expect(boardsCredits(12, [6, 6], null)).toBeNull();
  });
  it("counts the avatar in what the credits must cover", () => {
    expect(boardsCovered(203, 12, [6, 6], 30)).toBe(1);
    expect(boardsCovered(204, 12, [6, 6], 30)).toBe(2);
  });
});
