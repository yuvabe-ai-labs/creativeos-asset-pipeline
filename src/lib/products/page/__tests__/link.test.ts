import { describe, it, expect } from "vitest";
import { cleanProductLink, LINK_PROBLEM } from "../link";

describe("cleanProductLink", () => {
  it.each([
    ["  https://shop.example/p/1#reviews ", "https://shop.example/p/1"],
    ["http://shop.example/p?id=2", "http://shop.example/p?id=2"],
    ["shop.example/p", null],
    ["javascript:alert(1)", null],
    ["ftp://shop.example/p", null],
    ["https://localhost/p", null],
    ["https://user:pw@shop.example/p", null],
    ["", null],
    [`https://shop.example/${"a".repeat(2000)}`, null],
  ])("%s → %s", (raw, want) => expect(cleanProductLink(raw)).toBe(want));
  it("has one sentence for a link it can't use", () => expect(LINK_PROBLEM).toBe("Paste the link to the product's page."));
});
