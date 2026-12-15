import { describe, it, expect } from "vitest";
import { buildRoster, rosterLine, needsCard } from "../roster";

const pic = (id: string, source: any, name: string | null, url = `https://x/${id}.png`) => ({ id, url, source, name });

describe("buildRoster", () => {
  it("labels what the canvas knows, and never asks for a card for it", () => {
    const r = buildRoster([
      pic("a1", "avatar", "Nirmala"), pic("a1:sheet", "avatar-sheet", "Nirmala"),
      pic("p1", "product", "Buta-8 bottle"), pic("p1:1", "product-angle", "Buta-8 bottle"),
      pic("l1", "location", "Clean kitchen counter"), pic("s1", "storyboard", "S3 storyboard"),
    ], new Map());
    expect(r.map((e) => e.label)).toEqual([
      "person · Nirmala (avatar)",
      "person · Nirmala (avatar profile sheet: the same person as Nirmala)",
      "product · Buta-8 bottle",
      "product · Buta-8 bottle (another angle of the same product)",
      "location · Clean kitchen counter",
      "storyboard sketch · S3 storyboard",
    ]);
    expect(r.map((e) => e.handle)).toEqual(["nirmala", "nirmala-sheet", "buta-8-bottle", "buta-8-bottle-angle", "clean-kitchen-counter", "s3-storyboard"]);
    expect(["avatar", "avatar-sheet", "product", "product-angle", "location", "storyboard", "still"].some((s) => needsCard(s as any))).toBe(false);
  });

  it("uses the card for an upload or a generated picture, marked auto", () => {
    const r = buildRoster([pic("f1", "upload", "ChatGPT Image Nov 25.png", "u1"), pic("c1", "generated", null, "u2")], new Map([
      ["u1", { kind: "product", name: "Toyota Camry Sedan", about: "Silver-grey sedan from four angles" }],
      ["u2", { kind: "scene", name: "Silver sedan drift", about: "Sedan powerslides trailing smoke" }],
    ]));
    expect(r.map((e) => e.label)).toEqual([
      "product · Toyota Camry Sedan (auto: Silver-grey sedan from four angles)",
      "scene · Silver sedan drift (auto: Sedan powerslides trailing smoke)",
    ]);
    expect(r.map((e) => e.handle)).toEqual(["toyota-camry-sedan", "silver-sedan-drift"]);
  });

  it("never names an uploaded person, and marks them for the name check", () => {
    const [e] = buildRoster([pic("f1", "upload", "photo_1.jpg", "u1")], new Map([["u1", { kind: "person", name: "unnamed person", about: "Woman in a mustard kurta" }]]));
    expect(e.label).toBe("person · unnamed (auto: Woman in a mustard kurta)");
    expect(e.handle).toBe("unnamed-person");
    expect(e.unnamedPerson).toBe(true);
  });

  it("falls back to the file name, or the kind, when a picture has no card", () => {
    const r = buildRoster([pic("f1", "upload", "IMG_2034.jpg"), pic("c1", "generated", null), pic("c2", "generated", null)], new Map());
    expect(r.map((e) => e.label)).toEqual([
      "upload · IMG_2034.jpg (nothing else is known about it)",
      "generated picture · untitled",
      "generated picture · untitled",
    ]);
    expect(r.map((e) => e.handle)).toEqual(["img-2034", "generated-picture", "generated-picture-2"]);
  });

  it("groups an avatar's front and sheet, and a product's angles, as one thing", () => {
    const r = buildRoster([pic("a1", "avatar", "Ananya"), pic("a1:sheet", "avatar-sheet", "Ananya"), pic("p1", "product", "Pouch"), pic("p1:2", "product-angle", "Pouch")], new Map());
    expect(r.map((e) => e.group)).toEqual(["a1", "a1", "p1", "p1"]);
  });

  it("writes the line the writer reads before each picture", () => {
    const [e] = buildRoster([pic("p1", "product", "Buta-8 bottle")], new Map());
    expect(rosterLine(e, 3)).toBe("Reference image 4 · ref: buta-8-bottle · product · Buta-8 bottle");
  });

  it("never starts or ends a handle with a hyphen, even when the 32-character cut lands on one", () => {
    const [e] = buildRoster([pic("p1", "product", "abcdefghijklmnopqrstuvwxyzabcde fgh")], new Map());
    expect(e.handle).toBe("abcdefghijklmnopqrstuvwxyzabcde");
  });

  it("keeps the -sheet and -angle suffix whole, cutting the name to fit within 32 characters", () => {
    const name = "a".repeat(40);
    const [sheet, angle] = buildRoster([pic("a1:sheet", "avatar-sheet", name), pic("p1:1", "product-angle", name)], new Map());
    expect(sheet.handle).toBe(`${"a".repeat(26)}-sheet`);
    expect(angle.handle).toBe(`${"a".repeat(26)}-angle`);
    expect(sheet.handle.length).toBeLessThanOrEqual(32);
    expect(angle.handle.length).toBeLessThanOrEqual(32);
  });

  it("keeps handles unique when a suffixed handle collides with a real name", () => {
    const r = buildRoster([pic("p1", "product", "a"), pic("p2", "product", "a"), pic("p3", "product", "a-2")], new Map());
    expect(r.map((e) => e.handle)).toEqual(["a", "a-2", "a-2-2"]);
  });

  it("treats a blank or whitespace-only name as missing and uses the fallback", () => {
    const r = buildRoster([pic("a1", "avatar", "   "), pic("a1:sheet", "avatar-sheet", ""), pic("f1", "upload", "  ")], new Map());
    expect(r.map((e) => e.label)).toEqual([
      "person · person (avatar)",
      "person · person (avatar profile sheet: the same person as person)",
      "upload · untitled",
    ]);
    expect(r.some((e) => e.label.includes("·  "))).toBe(false);
  });
});

describe("cardKind", () => {
  it("is the card's kind when the label came from a card, else null", () => {
    const r = buildRoster([pic("a1", "avatar", "Nirmala"), pic("f1", "upload", "x.png", "u1"), pic("f2", "upload", "y.png", "u2")], new Map([
      ["u1", { kind: "style" as const, name: "Warm light", about: "Golden hour colour" }],
    ]));
    expect(r.map((e) => e.cardKind)).toEqual([null, "style", null]);
  });
});

describe("buildRoster with a picture's history (D620)", () => {
  const hist = (avatars: string[], madeFrom: string[] = [], asked = "x") => ({ avatars, madeFrom, asked });
  it("adds what a generated picture was made from and asked for", () => {
    const [e] = buildRoster([{ ...pic("c1", "generated", null, "u1"), history: hist(["Kiran"], ["Kiran (avatar)", "Buta-8 pack (product)"], "kiran picks the pack") }],
      new Map([["u1", { kind: "scene", name: "Kiran picks pack", about: "Man at a shelf" }]]));
    expect(e.label).toBe('scene · Kiran picks pack (auto: Man at a shelf) · made from: Kiran (avatar), Buta-8 pack (product) · asked for: "kiran picks the pack"');
  });
  it("names a person picture made from exactly one avatar as that avatar", () => {
    const [e] = buildRoster([{ ...pic("c1", "generated", null, "u1"), history: hist(["Rina"], ["Rina (avatar)"]) }],
      new Map([["u1", { kind: "person", name: "unnamed person", about: "Woman backstage" }]]));
    expect(e.label.startsWith("person · Rina (made from the avatar Rina) (auto: Woman backstage)")).toBe(true);
    expect([e.unnamedPerson, e.displayName, e.handle]).toEqual([false, "Rina", "rina"]);
  });
  it("keeps a person unnamed when two avatars made it, or none", () => {
    for (const avatars of [["Ajai", "Swetha"], []]) {
      const [e] = buildRoster([{ ...pic("c1", "generated", null, "u1"), history: hist(avatars) }], new Map([["u1", { kind: "person", name: "unnamed person", about: "x" }]]));
      expect(e.unnamedPerson).toBe(true);
    }
  });
  it("uses a person's name a card kept from the operator's prompt", () => {
    const [e] = buildRoster([pic("c1", "generated", null, "u1")], new Map([["u1", { kind: "person", name: "Sneha", about: "Woman outside a pub" }]]));
    expect([e.label, e.unnamedPerson, e.displayName]).toEqual(["person · Sneha (auto: Woman outside a pub)", false, "Sneha"]);
  });
});

describe("frame sheets (D622)", () => {
  it("calls a generated picture of several frames a frame sheet, never a storyboard", () => {
    const [g, u] = buildRoster([pic("c1", "generated", null, "u1"), pic("f1", "upload", "board.png", "u2")], new Map([
      ["u1", { kind: "storyboard", name: "Papa Vendor Storyboard", about: "Four market panels" }],
      ["u2", { kind: "storyboard", name: "Pencil board", about: "Sketch panels" }],
    ]));
    expect(g.label).toBe("frame sheet · Papa Vendor Storyboard (auto: Four market panels)");
    expect(u.label).toBe("storyboard · Pencil board (auto: Sketch panels)");
  });
});
