import * as z from "zod";
import { apiError, apiOk, withClient, withTryCatch } from "@/lib/api/route-helpers";
import { addClientProduct, listClientProducts, ProductNameTakenError } from "@/lib/db/products";
import { getTemplateCategoryOnly } from "@/lib/db/templates";
import { NAME_TAKEN, NOT_SUPPORTED, parseProductBody, prepareProductForm } from "@/lib/products/prepare";

type Ctx = { params: Promise<{ id: string }> };

// GET  /api/clients/:id/products → { products }
// POST /api/clients/:id/products { ProductForm } → 201 { id }
// A brand's products. A new product's category must exist and be switched on.

export async function GET(req: Request, { params }: Ctx) {
  return withClient(req, params, { need: "view" }, (clientId) =>
    withTryCatch("Could not load the products.", async () => apiOk({ products: await listClientProducts(clientId) })),
  );
}

export async function POST(req: Request, { params }: Ctx) {
  return withClient(req, params, { need: "edit" }, (clientId, _client, caller, orgId) =>
    withTryCatch("Could not save the product.", async () => {
      const parsed = parseProductBody(await req.json().catch(() => null), clientId);
      if (!parsed.ok) return apiError(parsed.error, 400);
      if (!z.uuid().safeParse(parsed.form.categoryId).success) return apiError(NOT_SUPPORTED, 400);
      const category = await getTemplateCategoryOnly(parsed.form.categoryId);
      if (!category || !category.active) return apiError(NOT_SUPPORTED, 400);
      const prepared = prepareProductForm(parsed.form, category);
      if (!prepared.ok) return apiError(prepared.error, 400);
      try {
        return apiOk({ id: await addClientProduct({ orgId, clientId, userId: caller.userId, form: prepared.form }) }, 201);
      } catch (e) {
        if (e instanceof ProductNameTakenError) return apiError(NAME_TAKEN, 409);
        throw e;
      }
    }),
  );
}
