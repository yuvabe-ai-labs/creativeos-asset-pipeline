import { describe, it, expect } from "vitest";
import { cleanPortraitText, hasFiller } from "../portrait-text";

describe("cleanPortraitText (D691)", () => {
  it("drops parts that only say something is unknown, and the closing full stop", () => {
    expect(cleanPortraitText("Male, about 27; accent and background unspecified. Loud, teasing tone.")).toBe("Male, about 27; loud, teasing tone");
    expect(cleanPortraitText("Curly dark hair, round glasses, blue striped shirt.")).toBe("Curly dark hair, round glasses, blue striped shirt");
    expect(cleanPortraitText("Woman, around 30, Indian English, calm")).toBe("Woman, around 30, Indian English, calm");
  });
  it("tells a filler part apart", () => {
    expect(hasFiller("accent unknown")).toBe(true);
    expect(hasFiller("Indian English, calm")).toBe(false);
  });
});
