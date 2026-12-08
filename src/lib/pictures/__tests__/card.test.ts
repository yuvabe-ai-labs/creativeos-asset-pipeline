import { describe, it, expect, vi } from "vitest";
vi.mock("server-only", () => ({}));
const create = vi.fn();
const createOpenAI = vi.fn((_o?: unknown) => ({ chat: { completions: { create } } }));
vi.mock("@/lib/openai/server", () => ({ createOpenAI: (o?: unknown) => createOpenAI(o) }));
import { cardHint, parseCard, CARD_SYSTEM, writeCard } from "../card";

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
  it("never keeps a person's name read off the picture", () => {
    expect(parseCard({ kind: "person", name: "Priya", about: "Woman in a mustard kurta" })?.name).toBe("unnamed person");
    expect(parseCard({ kind: "person", name: "Priya", about: "x" }, { filename: "Priya.png" })?.name).toBe("unnamed person");
    expect(parseCard({ kind: "person", name: "Priya", about: "x" }, { prompt: "a woman walks, Priyanka style" })?.name).toBe("unnamed person");
  });
  it("keeps a person's name the operator's generation prompt gives (D620)", () => {
    expect(parseCard({ kind: "person", name: "Sneha", about: "x" }, { prompt: "wide shot of sneha waiting outside" })?.name).toBe("Sneha");
    expect(parseCard({ kind: "person", name: "unnamed person", about: "x" }, { prompt: "sneha" })?.name).toBe("unnamed person");
  });
  it("rejects an unknown kind or empty text", () => {
    expect(parseCard({ kind: "animal", name: "Dog", about: "A dog" })).toBeNull();
    expect(parseCard({ kind: "product", name: " ", about: "x" })).toBeNull();
    expect(parseCard(null)).toBeNull();
  });
});

describe("CARD_SYSTEM", () => {
  it("names a person only from the generation prompt, never from a face (D620)", () => {
    expect(CARD_SYSTEM).toContain("A person gets a personal name only when the generation prompt in the context names that person in so many words");
    expect(CARD_SYSTEM).toContain("Never guess a name from a face.");
  });
  it("keeps a person on their own and calls people doing something a scene (D620)", () => {
    expect(CARD_SYSTEM).toContain("person (one person on their own, or the same person from several angles, with no action or setting that matters)");
    expect(CARD_SYSTEM).toContain("scene (a full scene: people doing something somewhere, or with things around them)");
  });
});

describe("writeCard", () => {
  const reply = (content: string) => ({ choices: [{ message: { content } }], usage: null });
  it("returns the parsed card and gives the call a 15 s timeout and one retry", async () => {
    create.mockResolvedValueOnce(reply(JSON.stringify({ kind: "product", name: "Chai pouch", about: "Red pouch" })));
    expect(await writeCard("https://x/a.png", {})).toEqual({ kind: "product", name: "Chai pouch", about: "Red pouch" });
    expect(create.mock.calls.at(-1)![1]).toMatchObject({ timeout: 15000 });
    expect(createOpenAI).toHaveBeenLastCalledWith({ maxRetries: 1 });
  });
  it("names a person from the prompt it was given", async () => {
    create.mockResolvedValueOnce(reply(JSON.stringify({ kind: "person", name: "Sneha", about: "Woman outside a pub" })));
    expect((await writeCard("https://x/a.png", { prompt: "wide shot of sneha outside the pub" }))?.name).toBe("Sneha");
  });
  it("returns null on a thrown error or malformed JSON", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    create.mockRejectedValueOnce(new Error("timeout"));
    expect(await writeCard("https://x/a.png", {})).toBeNull();
    create.mockResolvedValueOnce(reply("not json"));
    expect(await writeCard("https://x/a.png", {})).toBeNull();
    err.mockRestore();
  });
});
