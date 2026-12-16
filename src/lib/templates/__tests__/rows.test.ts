import { describe, it, expect } from "vitest";
import { toCategory, toConcept } from "../rows";

describe("template rows", () => {
  it("maps rows and treats non-array jsonb as empty", () => {
    expect(toCategory({ id: "c1", key: "skin", name: "Skin", active: true, product_types: null, fields: null, sort: 0 }).fields).toEqual([]);
    const k = toConcept({ id: "k1", category_id: "c1", name: "N", idea: "i", clip_url: null, product_types: null, on_screen: "person", sound: "music", length_seconds: 15, beats: [{ label: "HOOK", shot: "s" }], variables: null, active: true, sort: 2 });
    expect(k.beats).toEqual([{ label: "HOOK", shot: "s", at: null, variables: [] }]);
    expect(k.variables).toEqual([]);
    expect(k.sound).toBe("music");
    expect(k.categoryId).toBe("c1");
  });
  it("reads a stored beat with an unknown label as BODY", () => {
    const k = toConcept({ id: "k1", category_id: "c1", name: "N", idea: "i", clip_url: null, product_types: [], on_screen: "hands", sound: "voice", length_seconds: 20, beats: [{ label: "TWIST", shot: "s", at: 2, variables: ["who"] }], variables: [], active: true, sort: 0 });
    expect(k.beats[0]).toEqual({ label: "BODY", shot: "s", at: 2, variables: ["who"] });
  });
});
