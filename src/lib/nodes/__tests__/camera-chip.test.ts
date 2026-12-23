import { describe, it, expect } from "vitest";
import { clampCameraAt, queryWantsCamera, shiftCameraAt } from "../camera-chip";

// D656 — the camera chip's place in a shot's text. Display only: these never touch the prompt.
describe("clampCameraAt", () => {
  it("shows a chip with no stored place at the start of the shot", () => {
    expect(clampCameraAt("She walks in.", undefined)).toBe(0);
    expect(clampCameraAt("She walks in.", null)).toBe(0);
  });

  it("keeps a stored place inside the text", () => {
    expect(clampCameraAt("She walks in.", 4)).toBe(4);
    expect(clampCameraAt("She walks in.", 99)).toBe(13);
    expect(clampCameraAt("She walks in.", -3)).toBe(0);
  });
});

describe("shiftCameraAt", () => {
  // "She @pu walks" with the `@pu` (4..7) replaced by "<IMAGE_REF_1> " (14 characters).
  it("moves a chip after the edit with the text after it", () => {
    expect(shiftCameraAt(10, 4, 7, 14)).toBe(21);
    expect(shiftCameraAt(7, 4, 7, 14)).toBe(18);
  });

  it("leaves a chip before the edit where it is", () => {
    expect(shiftCameraAt(2, 4, 7, 14)).toBe(2);
    expect(shiftCameraAt(4, 4, 7, 14)).toBe(4);
  });

  it("follows a deletion", () => {
    expect(shiftCameraAt(10, 4, 7, 0)).toBe(7);
  });
});

describe("queryWantsCamera", () => {
  it("shows the camera row for an empty query and for camera words", () => {
    for (const q of ["", "cam", "camera", "move", "movement", "angle", "sh", "camera movement", "Camera mov"])
      expect(queryWantsCamera(q)).toBe(true);
  });

  it("hides it for anything else", () => {
    for (const q of ["col", "img", "x"]) expect(queryWantsCamera(q)).toBe(false);
  });
});
