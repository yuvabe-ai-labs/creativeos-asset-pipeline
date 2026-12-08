import { describe, it, expect } from "vitest";
import { buildUserContent } from "../compose-message";
import type { UpstreamPreview } from "../resolve-inputs";

const base = { nodeId: "n", versionId: null, label: "X", text: "" };

describe("buildUserContent vision handling", () => {
  it("treats a composite upstream WITH a fileUrl as a vision part (D312)", () => {
    const up: UpstreamPreview[] = [
      { ...base, type: "composite", fileUrl: "https://x/c.png", fileKind: "image" },
    ];
    expect(buildUserContent("PROMPT", up)).toContainEqual({
      type: "image_url",
      image_url: { url: "https://x/c.png", detail: "auto" },
    });
  });

  it("treats an image-gen upstream WITH a fileUrl as a vision part", () => {
    const up: UpstreamPreview[] = [
      { ...base, type: "image-gen", fileUrl: "https://x/img.png", fileKind: "image" },
    ];
    const content = buildUserContent("PROMPT", up);
    expect(Array.isArray(content)).toBe(true);
    expect(content).toContainEqual({ type: "image_url", image_url: { url: "https://x/img.png", detail: "auto" } });
  });

  it("does NOT treat an image-gen upstream WITHOUT a fileUrl as vision (image-Prompt path)", () => {
    const up: UpstreamPreview[] = [{ ...base, type: "image-gen", text: "https://x/img.png" }];
    const content = buildUserContent("PROMPT", up);
    expect(content).toBe("PROMPT"); // plain string — no vision part
  });
});

describe("buildUserContent imageLabels (D619)", () => {
  const img = (id: string) => ({ nodeId: id, label: "File", type: "file", text: "", fileKind: "image", fileUrl: `https://x/${id}.png` });
  it("puts each given label in front of its picture", () => {
    const c = buildUserContent("TURN", [img("a"), img("b")] as any, { labelImages: true, imageLabels: ["Reference image 1 · ref: a · product · A", "Reference image 2 · ref: b · location · B"] }) as any[];
    expect(c[1]).toEqual({ type: "text", text: "Reference image 1 · ref: a · product · A" });
    expect(c[3]).toEqual({ type: "text", text: "Reference image 2 · ref: b · location · B" });
  });
  it("keeps the old label when none is given", () => {
    const c = buildUserContent("TURN", [img("a")] as any, { labelImages: true }) as any[];
    expect(c[1]).toEqual({ type: "text", text: "Reference image 1:" });
  });
});
