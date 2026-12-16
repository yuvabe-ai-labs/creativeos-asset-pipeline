import { describe, it, expect, vi, beforeEach } from "vitest";
import { skin as cat, nightRoutine, SKIN_ID } from "@/lib/templates/__tests__/fixtures";

vi.mock("server-only", () => ({}));
const m = vi.hoisted(() => ({
  requireSuperAdmin: vi.fn(), revalidatePath: vi.fn(), isTemplateClipUrl: vi.fn(),
  getTemplateCategory: vi.fn(), addTemplateCategory: vi.fn(), saveTemplateCategory: vi.fn(), saveTemplateConcept: vi.fn(),
}));
vi.mock("@/lib/auth/require-super-admin", () => ({ requireSuperAdmin: m.requireSuperAdmin }));
vi.mock("next/cache", () => ({ revalidatePath: m.revalidatePath }));
vi.mock("@/lib/storage", () => ({ isTemplateClipUrl: m.isTemplateClipUrl }));
vi.mock("@/lib/db/templates", () => ({
  getTemplateCategory: m.getTemplateCategory, addTemplateCategory: m.addTemplateCategory,
  saveTemplateCategory: m.saveTemplateCategory, saveTemplateConcept: m.saveTemplateConcept,
}));

import { addTemplateCategoryAction, saveTemplateCategoryAction, saveTemplateConceptAction } from "./templates";

const category = { id: SKIN_ID, name: cat.name, active: cat.active, productTypes: cat.productTypes, fields: cat.fields };
const concept = {
  id: null as string | null, categoryId: nightRoutine.categoryId, name: nightRoutine.name, idea: nightRoutine.idea, clipUrl: nightRoutine.clipUrl,
  productTypes: nightRoutine.productTypes, onScreen: nightRoutine.onScreen, sound: nightRoutine.sound, lengthSeconds: nightRoutine.lengthSeconds,
  beats: nightRoutine.beats, variables: nightRoutine.variables, active: nightRoutine.active,
};

beforeEach(() => {
  for (const fn of Object.values(m)) fn.mockReset();
  m.requireSuperAdmin.mockResolvedValue({ userId: "admin-1", orgId: "org-1", platformRole: "super_admin" });
  m.getTemplateCategory.mockResolvedValue({ category: cat, concepts: [] });
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("Templates actions", () => {
  it("are for super admins only", async () => {
    m.requireSuperAdmin.mockRejectedValue(new Error("NOT_FOUND"));
    await expect(saveTemplateCategoryAction(category)).rejects.toThrow("NOT_FOUND");
    await expect(saveTemplateConceptAction(concept)).rejects.toThrow("NOT_FOUND");
    await expect(addTemplateCategoryAction({ name: "Hair" })).rejects.toThrow("NOT_FOUND");
    expect(m.saveTemplateCategory).not.toHaveBeenCalled();
  });
  it("adds a category by name and returns its id", async () => {
    m.addTemplateCategory.mockResolvedValue("new-id");
    await expect(addTemplateCategoryAction({ name: " Hair " })).resolves.toEqual({ id: "new-id" });
    expect(m.addTemplateCategory).toHaveBeenCalledWith("Hair", "admin-1");
    await expect(addTemplateCategoryAction({ name: "" })).resolves.toEqual({ error: "Give the category a name." });
  });
  it("saves a category and refreshes the list and its page", async () => {
    await expect(saveTemplateCategoryAction(category)).resolves.toEqual({});
    expect(m.saveTemplateCategory).toHaveBeenCalledWith(category, "admin-1");
    expect(m.revalidatePath).toHaveBeenCalledWith("/admin/templates");
    expect(m.revalidatePath).toHaveBeenCalledWith(`/admin/templates/${SKIN_ID}`);
  });
  it("says so when the category has gone", async () => {
    m.getTemplateCategory.mockResolvedValue(null);
    await expect(saveTemplateCategoryAction(category)).resolves.toEqual({ error: "That category no longer exists." });
    await expect(saveTemplateConceptAction(concept)).resolves.toEqual({ error: "That category no longer exists." });
  });
  it("refuses to drop a product type a concept still suits", async () => {
    m.getTemplateCategory.mockResolvedValue({ category: { ...cat, productTypes: ["Night cream", "Serum"] }, concepts: [{ name: "Night routine", productTypes: ["Serum"], variables: [] }] });
    await expect(saveTemplateCategoryAction({ ...category, productTypes: ["Night cream"] }))
      .resolves.toEqual({ error: "Night routine still suits Serum. Take Serum off the concept first." });
  });
  it("refuses to remove a variable a concept still uses", async () => {
    m.getTemplateCategory.mockResolvedValue({ category: cat, concepts: [{ name: "Mirror talk", productTypes: [], variables: [{ key: "who", example: "" }] }] });
    await expect(saveTemplateCategoryAction({ ...category, fields: category.fields.filter((f) => f.key !== "who") }))
      .resolves.toEqual({ error: "Mirror talk still uses Who. Untick Who on the concept first." });
    expect(m.saveTemplateCategory).not.toHaveBeenCalled();
  });
  it("refuses to make fixed a variable a concept still uses", async () => {
    m.getTemplateCategory.mockResolvedValue({ category: cat, concepts: [{ name: "Mirror talk", productTypes: [], variables: [{ key: "who", example: "" }] }] });
    await expect(saveTemplateCategoryAction({ ...category, fields: category.fields.map((f) => (f.key === "who" ? { ...f, kind: "fixed" as const } : f)) }))
      .resolves.toEqual({ error: "Mirror talk still uses Who. Untick Who on the concept first." });
  });
  it("refuses a concept that suits a type its category doesn't cover", async () => {
    m.getTemplateCategory.mockResolvedValue({ category: { ...cat, productTypes: ["Night cream"] }, concepts: [] });
    await expect(saveTemplateConceptAction({ ...concept, productTypes: ["Shampoo"] }))
      .resolves.toEqual({ error: "Skin doesn't cover Shampoo. Add it to the category's product types first." });
  });
  it("refuses a concept whose variable the category doesn't have", async () => {
    await expect(saveTemplateConceptAction({ ...concept, variables: [{ key: "price", example: "" }], beats: [{ label: "HOOK", shot: "s", at: null, variables: [] }] }))
      .resolves.toEqual({ error: "Skin has no variable called price." });
  });
  it("refuses a second concept of the same name in a category", async () => {
    m.getTemplateCategory.mockResolvedValue({ category: cat, concepts: [nightRoutine] });
    await expect(saveTemplateConceptAction({ ...concept, name: "night routine" }))
      .resolves.toEqual({ error: "Skin already has a concept called Night routine. Give this one another name." });
    m.saveTemplateConcept.mockResolvedValue(nightRoutine.id);
    await expect(saveTemplateConceptAction({ ...concept, id: nightRoutine.id })).resolves.toEqual({ id: nightRoutine.id });
  });
  it("refuses a video that isn't one of ours", async () => {
    m.isTemplateClipUrl.mockReturnValue(false);
    await expect(saveTemplateConceptAction({ ...concept, clipUrl: "https://elsewhere.example/x.mp4" }))
      .resolves.toEqual({ error: "Upload the video again." });
    expect(m.saveTemplateConcept).not.toHaveBeenCalled();
  });
  it("saves a concept with no video yet", async () => {
    m.saveTemplateConcept.mockResolvedValue("k1");
    await expect(saveTemplateConceptAction(concept)).resolves.toEqual({ id: "k1" });
    expect(m.isTemplateClipUrl).not.toHaveBeenCalled();
  });
  it("saves a concept, returns its id and refreshes both pages", async () => {
    m.isTemplateClipUrl.mockReturnValue(true);
    m.saveTemplateConcept.mockResolvedValue("k1");
    await expect(saveTemplateConceptAction({ ...concept, clipUrl: "https://storage.example/templates/clips/x.mp4" })).resolves.toEqual({ id: "k1" });
    expect(m.revalidatePath).toHaveBeenCalledWith("/admin/templates");
    expect(m.revalidatePath).toHaveBeenCalledWith(`/admin/templates/${cat.id}`);
  });
  it("answers with a sentence when the write fails, and refreshes nothing", async () => {
    m.saveTemplateCategory.mockRejectedValue(new Error("db down"));
    await expect(saveTemplateCategoryAction(category)).resolves.toEqual({ error: "Could not save the change. Try again." });
    expect(m.revalidatePath).not.toHaveBeenCalled();
  });
});
