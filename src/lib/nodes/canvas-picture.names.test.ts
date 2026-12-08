import { describe, it, expect } from "vitest";
import { cardDisplayName, inputRowLabel, titleFromCard } from "./canvas-picture";

describe("D620 picture names on the canvas", () => {
  const cards: Record<string, { kind: string; name: string }> = {
    "https://x/c.png": { kind: "scene", name: "Kitchen walk" },
    "https://x/p.png": { kind: "person", name: "unnamed person" },
  };
  const cardOf = (url: string | undefined) => (url ? cards[url] : undefined);

  it("names an untitled picture by its card, and a typed title always wins", () => {
    expect(inputRowLabel("composite", { parsed: "https://x/c.png" }, "Composite", cardOf)).toBe("Kitchen walk");
    expect(inputRowLabel("composite", { parsed: "https://x/c.png", title: "Hero shot" }, "Composite", cardOf)).toBe("Hero shot");
    expect(inputRowLabel("file", { fileUrl: "https://x/p.png" }, "File", cardOf)).toBe("Unnamed person");
  });
  it("falls back to the type when there is no card or no reader", () => {
    expect(inputRowLabel("composite", { parsed: "https://x/none.png" }, "Composite", cardOf)).toBe("Composite");
    expect(inputRowLabel("composite", { parsed: "https://x/c.png" }, "Composite")).toBe("Composite");
  });
  it("shows a named person by name and an unnamed one as Unnamed person", () => {
    expect(cardDisplayName({ kind: "person", name: "Sneha" })).toBe("Sneha");
    expect(cardDisplayName({ kind: "person", name: "unnamed person" })).toBe("Unnamed person");
    expect(cardDisplayName(undefined)).toBeUndefined();
  });
});

describe("titleFromCard (D620)", () => {
  const card = { kind: "product", name: "Chai pouch" };
  it("fills an empty title or one made from the file name", () => {
    expect(titleFromCard({ title: "", filename: "IMG_2041.png" }, card)).toBe("Chai pouch");
    expect(titleFromCard({ title: "ChatGPT Image Nov 25", filename: "ChatGPT_Image_Nov-25.png" }, card)).toBe("Chai pouch");
    expect(titleFromCard({ title: "download.png", filename: "download.png" }, card)).toBe("Chai pouch");
  });
  it("never replaces a typed title, and leaves an unnamed person untitled", () => {
    expect(titleFromCard({ title: "Hero pouch", filename: "IMG_2041.png" }, card)).toBeNull();
    expect(titleFromCard({ title: "", filename: "a.png" }, { kind: "person", name: "unnamed person" })).toBeNull();
    expect(titleFromCard({ title: "", filename: "a.png" }, undefined)).toBeNull();
  });
});
