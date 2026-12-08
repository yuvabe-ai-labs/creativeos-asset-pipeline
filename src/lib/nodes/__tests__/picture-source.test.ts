import { describe, it, expect, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { pictureOf } from "../resolve-inputs";

const row = (type: string, data: Record<string, unknown>) => ({ nodeId: "n", versionId: null, type, data, activeOutput: null });

describe("pictureOf", () => {
  it("reads an avatar's front and sheet from the presenter mark", () => {
    expect(pictureOf(row("file", { presenter: true, title: "Ananya" }))).toEqual({ source: "avatar", name: "Ananya" });
    expect(pictureOf(row("file", { presenter: "sheet", title: "Ananya" }))).toEqual({ source: "avatar-sheet", name: "Ananya" });
  });
  it("reads a script product, its other angles and a location from the script tag", () => {
    expect(pictureOf(row("file", { scriptAsset: { kind: "product", id: "p", name: "Chai pouch", angle: 0 } }))).toEqual({ source: "product", name: "Chai pouch" });
    expect(pictureOf(row("file", { scriptAsset: { kind: "product", id: "p", name: "Chai pouch", angle: 2 } }))).toEqual({ source: "product-angle", name: "Chai pouch" });
    expect(pictureOf(row("file", { scriptAsset: { kind: "location", id: "l", name: "Kitchen", angle: 0 } }))).toEqual({ source: "location", name: "Kitchen" });
    expect(pictureOf(row("composite", { scriptAsset: { kind: "storyboard", id: "S3", name: "S3 storyboard", angle: 0 } }))).toEqual({ source: "storyboard", name: "S3 storyboard" });
    expect(pictureOf(row("composite", { scriptAsset: { kind: "still", id: "S3", name: "S3 still", angle: 0 } }))).toEqual({ source: "still", name: "S3 still" });
  });
  it("calls a generated picture generated, a drawing a sketch, anything else an upload", () => {
    expect(pictureOf(row("composite", { title: "Sofa still" }))).toEqual({ source: "generated", name: "Sofa still" });
    expect(pictureOf(row("image-gen", {}))).toEqual({ source: "generated", name: null });
    expect(pictureOf(row("draw", { title: "Layout" }))).toEqual({ source: "sketch", name: "Layout" });
    expect(pictureOf(row("file", { filename: "IMG_2034.jpg" }))).toEqual({ source: "upload", name: "IMG_2034.jpg" });
  });
});
