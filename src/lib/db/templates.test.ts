import { describe, it, expect, vi, beforeEach } from "vitest";
import { skin, skinFields, nightRoutine, SKIN_ID } from "@/lib/templates/__tests__/fixtures";

const mockFrom = vi.fn();
vi.mock("@/lib/supabase/server", () => ({ createServerSupabase: () => ({ from: mockFrom }) }));

import { getTemplateCategory, getTemplateCategoryOnly, listActiveTemplateCategories, listTemplateCategories, addTemplateCategory, saveTemplateCategory, saveTemplateConcept } from "./templates";

type Call = [method: string, ...args: unknown[]];
/** A stand-in for the chainable Supabase builder: every method returns the chain and is
 *  recorded; awaiting it (or `.single()` / `.maybeSingle()`) gives `result`. */
function chain(result: { data?: unknown; error?: unknown }) {
  const calls: Call[] = [];
  const c: Record<string, unknown> = new Proxy({}, {
    get(_, key: string) {
      if (key === "then") return (resolve: (v: unknown) => void) => resolve({ data: null, error: null, ...result });
      return (...args: unknown[]) => { calls.push([key, ...args]); return c; };
    },
  });
  return { c, calls, arg: (method: string) => calls.find((x) => x[0] === method)?.[1] };
}
const queue = (...chains: ReturnType<typeof chain>[]) => chains.forEach((x) => mockFrom.mockReturnValueOnce(x.c));

const skinRow = { id: SKIN_ID, key: "skin", name: "Skin", active: false, product_types: skin.productTypes, fields: skinFields, sort: 0 };
const conceptForm = { ...nightRoutine, id: null as string | null };

beforeEach(() => mockFrom.mockReset());

describe("template db access", () => {
  it("lists categories with how many concepts each has and how many have a video, in one query", async () => {
    const q = chain({ data: [{ ...skinRow, template_concepts: [{ id: "a", clip_url: "u" }, { id: "b", clip_url: null }] }] });
    queue(q);
    const out = await listTemplateCategories();
    expect(out[0]).toMatchObject({ name: "Skin", conceptCount: 2, clipCount: 1 });
    expect(mockFrom).toHaveBeenCalledTimes(1);
  });
  it("lists only the categories that are switched on, in order", async () => {
    const q = chain({ data: [{ ...skinRow, active: true }] });
    queue(q);
    const out = await listActiveTemplateCategories();
    expect(out.map((c) => c.name)).toEqual(["Skin"]);
    expect(q.calls.find((x) => x[0] === "eq")).toEqual(["eq", "active", true]);
    expect(q.calls.filter((x) => x[0] === "order").map((x) => x[1])).toEqual(["sort", "name"]);
    expect(mockFrom).toHaveBeenCalledTimes(1);
  });
  it("returns null for a category that isn't there", async () => {
    queue(chain({ data: null }));
    expect(await getTemplateCategory("missing")).toBeNull();
  });
  it("reads one category without its concepts, in one query", async () => {
    const q = chain({ data: skinRow });
    queue(q);
    const out = await getTemplateCategoryOnly(SKIN_ID);
    expect(out?.name).toBe("Skin");
    expect(q.arg("select")).toBe("id, key, name, active, product_types, fields, sort");
    expect(q.calls).toContainEqual(["eq", "id", SKIN_ID]);
    expect(mockFrom).toHaveBeenCalledTimes(1);
    queue(chain({ data: null }));
    expect(await getTemplateCategoryOnly("missing")).toBeNull();
  });
  it("returns a category with its concepts in order", async () => {
    const row = (name: string, sort: number) => ({ id: name, category_id: SKIN_ID, name, idea: "i", clip_url: null, product_types: [], on_screen: "person", sound: "voice", length_seconds: 20, beats: [], variables: [], active: true, sort });
    queue(chain({ data: { ...skinRow, template_concepts: [row("B", 1), row("A", 1), row("C", 0)] } }));
    const out = await getTemplateCategory(SKIN_ID);
    expect(out?.category.fields).toHaveLength(11);
    expect(out?.concepts.map((c) => c.name)).toEqual(["C", "A", "B"]);
  });
  it("adds a category switched off, with a key of its own and one starter field", async () => {
    const keys = chain({ data: [{ key: "skin" }, { key: "hair" }] });
    const insert = chain({ data: { id: "new-id" } });
    queue(keys, insert);
    expect(await addTemplateCategory("Hair", "admin-1")).toBe("new-id");
    expect(insert.arg("insert")).toMatchObject({
      key: "hair_2", name: "Hair", active: false, sort: 2, updated_by: "admin-1",
      fields: [{ key: "what_it_is", name: "What it is", hint: "One line: the product", kind: "fixed" }],
    });
  });
  it("saves a category's fields with their keys, and who saved it", async () => {
    const q = chain({});
    queue(q);
    await saveTemplateCategory({ id: SKIN_ID, name: "Skin", active: true, productTypes: ["Serum"], fields: [{ key: "concern", name: "Skin concern", hint: "", kind: "variable" }, { name: "Price", hint: "", kind: "variable" }] }, "admin-1");
    expect(q.arg("update")).toMatchObject({
      name: "Skin", active: true, product_types: ["Serum"], updated_by: "admin-1",
      fields: [{ key: "concern", name: "Skin concern", hint: "", kind: "variable" }, { key: "price", name: "Price", hint: "", kind: "variable" }],
    });
    expect(q.calls).toContainEqual(["eq", "id", SKIN_ID]);
  });
  it("inserts a new concept one place after the last, with its video, sound and variables", async () => {
    const last = chain({ data: [{ sort: 5 }] });
    const insert = chain({ data: { id: "k1" } });
    queue(last, insert);
    expect(await saveTemplateConcept({ ...conceptForm, clipUrl: "https://storage.example/templates/clips/x.mp4", sound: "music" }, "admin-1")).toBe("k1");
    expect(insert.arg("insert")).toMatchObject({
      category_id: SKIN_ID, sort: 6, sound: "music", clip_url: "https://storage.example/templates/clips/x.mp4",
      variables: nightRoutine.variables, beats: nightRoutine.beats, on_screen: "person", length_seconds: 20, updated_by: "admin-1",
    });
  });
  it("updates an existing concept in its own category without moving it", async () => {
    const q = chain({ data: { id: nightRoutine.id } });
    queue(q);
    expect(await saveTemplateConcept({ ...conceptForm, id: nightRoutine.id }, "admin-1")).toBe(nightRoutine.id);
    expect(q.arg("update")).not.toHaveProperty("sort");
    expect(q.calls).toContainEqual(["eq", "id", nightRoutine.id]);
    expect(q.calls).toContainEqual(["eq", "category_id", SKIN_ID]);
  });
  it("throws a database error, never swallows it", async () => {
    queue(chain({ error: new Error("boom") }));
    await expect(saveTemplateCategory({ id: SKIN_ID, name: "Skin", active: false, productTypes: [], fields: [{ name: "A", hint: "", kind: "fixed" }] }, "admin-1")).rejects.toThrow("boom");
    queue(chain({ error: new Error("down") }));
    await expect(listTemplateCategories()).rejects.toThrow("down");
  });
});
