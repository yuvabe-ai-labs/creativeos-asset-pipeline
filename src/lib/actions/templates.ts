"use server";

import * as z from "zod";
import { revalidatePath } from "next/cache";
import { requireSuperAdmin } from "@/lib/auth/require-super-admin";
import { addTemplateCategory, getTemplateCategory, saveTemplateCategory, saveTemplateConcept } from "@/lib/db/templates";
import { isTemplateClipUrl } from "@/lib/storage";
import { TEMPLATES_PAGE } from "@/lib/templates/constants";
import { conceptVariableError, typesStillInUse, variablesStillInUse, withFieldKeys } from "@/lib/templates/fields";
import { CategoryFormSchema, ConceptFormSchema, NewCategorySchema, type CategoryForm, type ConceptForm } from "@/lib/templates/schema";

// Admin › Templates (spec 2026-12-09-template-reels-design.md §9, D649–D651). Platform
// administration, gated by requireSuperAdmin() like the other /admin actions, not withAction().
// A refusal is a sentence the admin can act on; nothing is written when one is returned.

export type TemplateActionResult = { error?: string; id?: string };

const SAVE_FAILED = "Could not save the change. Try again.";
const GONE = "That category no longer exists.";
const firstError = (e: z.ZodError) => e.issues[0]?.message ?? SAVE_FAILED;

async function run(categoryId: string | null, write: () => Promise<TemplateActionResult>): Promise<TemplateActionResult> {
  try {
    const result = await write();
    if (!result.error) {
      revalidatePath(TEMPLATES_PAGE);
      const id = categoryId ?? result.id;
      if (id) revalidatePath(`${TEMPLATES_PAGE}/${id}`);
    }
    return result;
  } catch (e) {
    console.error("[admin templates] could not save", e);
    return { error: SAVE_FAILED };
  }
}

/** A new category, switched off, with one starter field. Returns its id. */
export async function addTemplateCategoryAction(input: { name: string }): Promise<TemplateActionResult> {
  const admin = await requireSuperAdmin();
  const parsed = NewCategorySchema.safeParse(input);
  if (!parsed.success) return { error: firstError(parsed.error) };
  return run(null, async () => ({ id: await addTemplateCategory(parsed.data.name, admin.userId) }));
}

/** A category's name, switch, product types and fields. Refuses to take away a product type or a
 *  variable that one of its concepts still uses, naming the concept. */
export async function saveTemplateCategoryAction(form: CategoryForm): Promise<TemplateActionResult> {
  const admin = await requireSuperAdmin();
  const parsed = CategoryFormSchema.safeParse(form);
  if (!parsed.success) return { error: firstError(parsed.error) };
  return run(parsed.data.id, async () => {
    const found = await getTemplateCategory(parsed.data.id);
    if (!found) return { error: GONE };
    const removedTypes = found.category.productTypes.filter((t) => !parsed.data.productTypes.includes(t));
    const inUse = typesStillInUse(removedTypes, found.concepts)
      ?? variablesStillInUse(found.category.fields, withFieldKeys(parsed.data.fields), found.concepts);
    if (inUse) return { error: inUse };
    await saveTemplateCategory(parsed.data, admin.userId);
    return {};
  });
}

/** A concept, new or edited. This is the only way a concept is stored: a draft read from a video
 *  fills the form and is never saved on its own (D650). Returns the concept's id. */
export async function saveTemplateConceptAction(form: ConceptForm): Promise<TemplateActionResult> {
  const admin = await requireSuperAdmin();
  const parsed = ConceptFormSchema.safeParse(form);
  if (!parsed.success) return { error: firstError(parsed.error) };
  const concept = parsed.data;
  return run(concept.categoryId, async () => {
    const found = await getTemplateCategory(concept.categoryId);
    if (!found) return { error: GONE };
    const { category, concepts } = found;
    const stray = concept.productTypes.find((t) => !category.productTypes.includes(t));
    if (stray) return { error: `${category.name} doesn't cover ${stray}. Add it to the category's product types first.` };
    const variables = conceptVariableError(concept, category);
    if (variables) return { error: variables };
    const twin = concepts.find((c) => c.id !== concept.id && c.name.toLowerCase() === concept.name.toLowerCase());
    if (twin) return { error: `${category.name} already has a concept called ${twin.name}. Give this one another name.` };
    if (concept.clipUrl !== null && !isTemplateClipUrl(concept.clipUrl)) return { error: "Upload the video again." };
    return { id: await saveTemplateConcept(concept, admin.userId) };
  });
}
