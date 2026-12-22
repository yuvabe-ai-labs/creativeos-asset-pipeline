import { isProductPictureUrl } from "@/lib/storage";
import type { TemplateCategory } from "@/lib/templates/schema";
import { detailsForCategory, neededForIdeas } from "./answers";
import { ProductFormSchema, type ProductDetails, type ProductForm } from "./schema";

// The checks both write routes make before a product is stored, in the order a person would fix them.

export const PICTURES_AGAIN = "Add the pictures again.";
export const NOT_SUPPORTED = "That kind of product isn't supported yet.";
export const PICK_TYPE = "Pick the product type.";
export const NAME_TAKEN = "This brand already has a product with that name.";

/** Said for a detail ideas are built from that has no answer. */
export const needsAnswer = (name: string) => `Add at least one answer to ${name}.`;

export type Prepared = { ok: true; form: ProductForm } | { ok: false; error: string };

/** Parses the body (the schema's own message on a bad form), then checks every picture is this brand's. */
export function parseProductBody(body: unknown, clientId: string): Prepared {
  const parsed = ProductFormSchema.safeParse(body);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? PICK_TYPE };
  if (!parsed.data.pictures.every((p) => isProductPictureUrl(p.url, clientId))) return { ok: false, error: PICTURES_AGAIN };
  return { ok: true, form: parsed.data };
}

/** After the category is known: the product type is one it lists, every detail ideas are built from has an answer, and details are reduced to its own
 *  details (never refused), keeping the answers `stored` holds to details it no longer has. That the category exists, and for a new product is switched on, is the
 *  caller's to check before this. */
export function prepareProductForm(form: ProductForm, category: TemplateCategory, stored?: ProductDetails): Prepared {
  if (!category.productTypes.includes(form.productType)) return { ok: false, error: PICK_TYPE };
  const details = detailsForCategory(form.details, category.fields, stored);
  const [missing] = neededForIdeas(details, category.fields);
  if (missing) return { ok: false, error: needsAnswer(missing.name) };
  return { ok: true, form: { ...form, details } };
}
