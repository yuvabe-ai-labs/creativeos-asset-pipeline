import { describe, it, expect } from "vitest";
import { toCategory, toConcept } from "../rows";

const row = { id: "c1", key: "skin", name: "Skin", active: true, product_types: null, fields: null, rules: null, sort: 0 };
const conceptRow = {
  id: "k1", category_id: "c1", name: "N", idea: "i", camera_story: "", feel: "", clip_url: null, source: null, product_types: null,
  on_screen: "person", sound: "music", length_seconds: 15, beats: [], left_out: [], active: true, sort: 2,
};

describe("template rows", () => {
  it("maps rows and treats non-array jsonb as empty", () => {
    expect(toCategory(row).fields).toEqual([]);
    expect(toCategory(row).rules).toEqual([]);
    const k = toConcept(conceptRow);
    expect(k.beats).toEqual([]);
    expect(k.sound).toBe("music");
    expect(k.categoryId).toBe("c1");
  });
  it("reads a detail's tick, and an old row's kind as the tick", () => {
    expect(toCategory({ ...row, fields: [{ key: "who", name: "Who", hint: "", changes: true }] }).fields[0].changes).toBe(true);
    expect(toCategory({ ...row, fields: [{ key: "who", name: "Who", hint: "", kind: "variable" }] }).fields[0].changes).toBe(true);
    expect(toCategory({ ...row, fields: [{ key: "x", name: "X", hint: "" }] }).fields[0].changes).toBe(false);
    expect(toCategory({ ...row, fields: [{ key: "x", name: "X", hint: "" }] }).fields[0].suggest).toBe(false);
    expect(toCategory({ ...row, fields: [{ key: "who", name: "Who", hint: "", changes: true, suggest: true }] }).fields[0].suggest).toBe(true);
  });
  it("reads rules, a shot-sheet beat and a source; anything misshapen becomes empty", () => {
    expect(toCategory({ ...row, rules: ["a", 3] }).rules).toEqual(["a"]);
    const c = toConcept({ ...conceptRow, beats: [{ label: "HOOK", at: 0, job: "j", camera: 7 }], source: "nope", left_out: null });
    expect(c.beats[0]).toEqual({ label: "HOOK", at: 0, job: "j", begins: "", camera: "", light: "", framing: "", movement: "", product: "", sample: "", happens: "" });
    expect(c.source).toBeNull();
    expect(c.leftOut).toEqual([]);
  });
  it("reads a shot's What happens line, and an older shot without one as empty", () => {
    const beats = toConcept({ ...conceptRow, beats: [{ label: "STEP", at: 2, job: "j", happens: "She presses the pump twice." }, { label: "STEP", at: 3, job: "j" }] }).beats;
    expect(beats[0].happens).toBe("She presses the pump twice.");
    expect(beats[1].happens).toBe("");
  });
  it("reads a source with its four strings", () => {
    const source = { url: "u", by: "b", title: "t", description: "d" };
    expect(toConcept({ ...conceptRow, source }).source).toEqual(source);
  });
  it("reads a stored beat with an unknown label as BODY", () => {
    const k = toConcept({ ...conceptRow, beats: [{ label: "TWIST", job: "j", at: 2 }] });
    expect(k.beats[0].label).toBe("BODY");
    expect(k.beats[0].at).toBe(2);
  });
});
