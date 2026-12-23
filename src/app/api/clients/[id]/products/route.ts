import * as z from "zod";
import { apiError, apiOk, withClient, withTryCatch } from "@/lib/api/route-helpers";
import { addClientProduct, listClientProducts, ProductNameTakenError } from "@/lib/db/products";
import { getTemplateCategoryOnly } from "@/lib/db/templates";
import { PAGE_AGAIN } from "@/lib/products/constants";
import { prunePageRead } from "@/lib/products/page/prune";
import { getProductPageStatus } from "@/lib/products/page/status";
import { NAME_TAKEN, NOT_SUPPORTED, parseProductBody, prepareProductForm } from "@/lib/products/prepare";

type Ctx = { params: Promise<{ id: string }> };

// GET  /api/clients/:id/products → { products }
// POST /api/clients/:id/products { ProductForm } → 201 { id }
// A brand's products. A new product's category must exist and be switched on.

/** The page's pictures nobody chose are not kept (D686). Never fails the save that led here. */
async function dropUnchosen(clientId: string, jobId: string | undefined) {
  if (!jobId) return;
  try {
    await prunePageRead(clientId, jobId);
  } catch (e) {
    console.error("[api] could not drop a page's unchosen pictures", { jobId, error: e });
  }
}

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
      // The page must be one this brand read (rule 14). What is kept is the address that read holds.
      const { page } = parsed.form;
      const [category, pageRead] = await Promise.all([
        getTemplateCategoryOnly(parsed.form.categoryId),
        page ? getProductPageStatus(page.jobId, clientId) : null,
      ]);
      if (!category || !category.active) return apiError(NOT_SUPPORTED, 400);
      if (page && !pageRead) return apiError(PAGE_AGAIN, 400);
      const prepared = prepareProductForm({ ...parsed.form, page: page && pageRead ? { url: pageRead.url, jobId: page.jobId } : null }, category);
      if (!prepared.ok) return apiError(prepared.error, 400);
      try {
        const id = await addClientProduct({ orgId, clientId, userId: caller.userId, form: prepared.form });
        await dropUnchosen(clientId, prepared.form.page?.jobId);
        return apiOk({ id }, 201);
      } catch (e) {
        if (e instanceof ProductNameTakenError) return apiError(NAME_TAKEN, 409);
        throw e;
      }
    }),
  );
}
