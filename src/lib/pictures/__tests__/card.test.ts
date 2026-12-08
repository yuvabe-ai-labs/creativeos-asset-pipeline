import { describe, it, expect, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { cardHint, parseCard, CARD_SYSTEM } from "../card";

describe("cardHint", () => {
  it("passes an upload's file name and a generated picture's prompt", () => {
    expect(cardHint({ filename: "Black Toyota Vellfire Model Sheet.png" })).toBe("File name: Black Toyota Vellfire Model Sheet.png");
    expect(cardHint({ prompt: "Ananya holds the slides" })).toBe("It was generated from this prompt: Ananya holds the slides");
    expect(cardHint({})).toBe("No other context.");
  });
  it("cuts a long prompt to 600 characters", () => {
    expect(cardHint({ prompt: "x".repeat(900) }).length).toBe("It was generated from this prompt: ".length + 600);
  });
});

describe("parseCard", () => {
  it("keeps a well-formed card", () => {
    expect(parseCard({ kind: "product", name: "Toyota Camry Sedan", about: "Silver-grey sedan from four angles" }))
      .toEqual({ kind: "product", name: "Toyota Camry Sedan", about: "Silver-grey sedan from four angles" });
  });
  it("never keeps a person's name: a person is always unnamed", () => {
    expect(parseCard({ kind: "person", name: "Priya", about: "Woman in a mustard kurta" })?.name).toBe("unnamed person");
  });
  it("rejects an unknown kind or empty text", () => {
    expect(parseCard({ kind: "animal", name: "Dog", about: "A dog" })).toBeNull();
    expect(parseCard({ kind: "product", name: " ", about: "x" })).toBeNull();
    expect(parseCard(null)).toBeNull();
  });
});

describe("CARD_SYSTEM", () => {
  it("tells the model never to give a person a name", () => {
    expect(CARD_SYSTEM).toContain('Never give a person a personal name, even if the context has one: write "unnamed person".');
  });
});
