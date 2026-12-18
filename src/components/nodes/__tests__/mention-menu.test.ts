import { describe, it, expect } from "vitest";
import { visibleMenuItems, MENU_IMAGE_PREVIEW } from "../mention-menu";
import { atOffset } from "../mention-editor-dom";

const items = Array.from({ length: 6 }, (_, i) => ({ id: `n${i}`, label: `File: ${i}`, type: "file" }));

describe("the @ menu (D656)", () => {
  it("shows the first few images until expanded or filtered", () => {
    expect(visibleMenuItems(items, false, "")).toHaveLength(MENU_IMAGE_PREVIEW);
    expect(visibleMenuItems(items, true, "")).toHaveLength(6);
    expect(visibleMenuItems(items, false, "1")).toHaveLength(6);
  });

  it("finds the `@` the panel writes into, within the last 40 characters", () => {
    expect(atOffset("a shot in @cam", 14)).toBe(10);
    expect(atOffset("no at sign", 10)).toBe(-1);
    expect(atOffset(`@${"x".repeat(45)}`, 46)).toBe(-1);
  });
});
