import * as z from "zod";
import { apiError, apiOk, withClient, withTryCatch } from "@/lib/api/route-helpers";
import { getClientProduct, ProductNameTakenError, saveClientProduct } from "@/lib/db/products";
import { getTemplateCategoryOnly } from "@/lib/db/templates";
import { PAGE_AGAIN } from "@/lib/products/constants";
import { prunePageRead } from "@/lib/products/page/prune";
import { getProductPageStatus } from "@/lib/products/page/status";
import { NAME_TAKEN, NOT_SUPPORTED, parseProductBody, prepareProductForm } from "@/lib/products/prepare";

type Ctx = { params: Promise<{ id: string; productId: string }> };

// GET   /api/clients/:id/products/:productId → { product }
// PATCH /api/clients/:id/products/:productId { ProductForm } → { ok: true }
// A product is only ever reached through its own brand. Its category is the stored one: a
// categoryId in the body is ignored, because every detail on it is one of that category's fields.

const NOT_FOUND = "Not found";
const isUuid = (v: string) => z.uuid().safeParse(v).success;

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
    withTryCatch("Could not load the product.", async () => {
      const { productId } = await params;
      if (!isUuid(productId)) return apiError(NOT_FOUND, 404);
      const product = await getClientProduct(clientId, productId);
      return product ? apiOk({ product }) : apiError(NOT_FOUND, 404);
    }),
  );
}

export async function PATCH(req: Request, { params }: Ctx) {
  return withClient(req, params, { need: "edit" }, (clientId, _client, caller) =>
    withTryCatch("Could not save the product.", async () => {
      const { productId } = await params;
      if (!isUuid(productId)) return apiError(NOT_FOUND, 404);
      const [body, stored] = await Promise.all([req.json().catch(() => null), getClientProduct(clientId, productId)]);
      if (!stored) return apiError(NOT_FOUND, 404);
      const parsed = parseProductBody(body, clientId);
      if (!parsed.ok) return apiError(parsed.error, 400);
      // The page must be one this brand read (rule 14). What is kept is the address that read holds.
      const { page } = parsed.form;
      const [category, pageRead] = await Promise.all([
        getTemplateCategoryOnly(stored.categoryId),
        page ? getProductPageStatus(page.jobId, clientId) : null,
      ]);
      if (!category) return apiError(NOT_SUPPORTED, 400);
      if (page && !pageRead) return apiError(PAGE_AGAIN, 400);
      const prepared = prepareProductForm(
        { ...parsed.form, categoryId: stored.categoryId, page: page && pageRead ? { url: pageRead.url, jobId: page.jobId } : null },
        category, stored.details,
      );
      if (!prepared.ok) return apiError(prepared.error, 400);
      try {
        const saved = await saveClientProduct({ clientId, productId, userId: caller.userId, form: prepared.form });
        if (!saved) return apiError(NOT_FOUND, 404);
        await dropUnchosen(clientId, prepared.form.page?.jobId);
        return apiOk({ ok: true });
      } catch (e) {
        if (e instanceof ProductNameTakenError) return apiError(NAME_TAKEN, 409);
        throw e;
      }
    }),
  );
}
