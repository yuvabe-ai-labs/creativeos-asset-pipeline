import { describe, expect, it } from "vitest";
import { emptyDetails, setFixed } from "@/lib/products/answers";
import { whereToBuy } from "../where";

// Where to buy, on the end card (D742): looked up by code, never written by a model.

const details = (value: string) => setFixed(emptyDetails(), "where_to_buy", value);
const page = "https://www.purplle.com/p/x";

describe("where to buy", () => {
  it("the product's own detail wins over its page link", () => {
    expect(whereToBuy(details("  Our own shop "), page)).toBe("Our own shop");
  });
  it("a detail of 32 characters fits; one of 33 falls to the link", () => {
    expect(whereToBuy(details("x".repeat(32)), page)).toBe("x".repeat(32));
    expect(whereToBuy(details("x".repeat(33)), page)).toBe("purplle.com");
  });
  it("the site's name is the host in lower case, without www.", () => {
    expect(whereToBuy(emptyDetails(), "https://WWW.Purplle.com/p/x")).toBe("purplle.com");
  });
  it("a site name too long for the card is left off", () => {
    expect(whereToBuy(emptyDetails(), `https://www.${"x".repeat(29)}.com/p/x`)).toBe("");
    expect(whereToBuy(emptyDetails(), `https://www.${"x".repeat(28)}.com/p/x`)).toBe(`${"x".repeat(28)}.com`);
  });
  it("a broken link and no detail give nothing", () => {
    expect(whereToBuy(emptyDetails(), "not a link")).toBe("");
  });
  it("no details and no link do not throw", () => {
    expect(whereToBuy(null, page)).toBe("purplle.com");
    expect(whereToBuy(null, null)).toBe("");
  });
});
