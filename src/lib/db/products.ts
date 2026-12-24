import "server-only";
import { createServerSupabase } from "@/lib/supabase/server";
import { PRODUCT_COLUMNS, SUMMARY_COLUMNS, toProduct, toSummary } from "@/lib/products/rows";
import type { ClientProduct, ProductForm, ProductSummary } from "@/lib/products/schema";

// A brand's products (migration 0125). Read and written through the service role by the
// /api/clients/[id]/products routes, which have already checked the caller may act on the brand.
// Every query is scoped by client_id here too, so a product id from another brand is never reached.

const TABLE = "client_products";
const UNIQUE_VIOLATION = "23505";

type Row = Record<string, unknown>;

/** The brand already has a product of this name (the unique index on client_id, lower(name)). */
export class ProductNameTakenError extends Error {
  constructor() {
    super("This brand already has a product with that name.");
    this.name = "ProductNameTakenError";
  }
}

function fail(error: { code?: string }): never {
  if (error.code === UNIQUE_VIOLATION) throw new ProductNameTakenError();
  throw error;
}

/** The brand's products, newest first, with the category's name. One query. */
export async function listClientProducts(clientId: string): Promise<ProductSummary[]> {
  const supabase = createServerSupabase();
  const { data, error } = await supabase
    .from(TABLE)
    .select(SUMMARY_COLUMNS)
    .eq("client_id", clientId)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return ((data ?? []) as Row[]).map(toSummary);
}

/** The address of every picture of this brand's products that came with one page read (the index
 *  on page_job_id). A failed read throws: the caller removes what is not listed here. */
export async function listPicturesOfPage(clientId: string, pageJobId: string): Promise<string[]> {
  const supabase = createServerSupabase();
  const { data, error } = await supabase.from(TABLE).select("pictures").eq("client_id", clientId).eq("page_job_id", pageJobId);
  if (error) throw error;
  return ((data ?? []) as Array<{ pictures: Array<{ url: string }> | null }>).flatMap((r) => (r.pictures ?? []).map((p) => p.url));
}

/** Whether the brand has any product. Reads one id, not the list. A failed read throws. */
export async function clientHasProducts(clientId: string): Promise<boolean> {
  const supabase = createServerSupabase();
  const { data, error } = await supabase.from(TABLE).select("id").eq("client_id", clientId).limit(1);
  if (error) throw error;
  return (data ?? []).length > 0;
}

export async function getClientProduct(clientId: string, productId: string): Promise<ClientProduct | null> {
  const supabase = createServerSupabase();
  const { data, error } = await supabase.from(TABLE).select(PRODUCT_COLUMNS).eq("client_id", clientId).eq("id", productId).maybeSingle();
  if (error) throw error;
  return data ? toProduct(data as Row) : null;
}

export async function addClientProduct(args: { orgId: string; clientId: string; userId: string; form: ProductForm }): Promise<string> {
  const { orgId, clientId, userId, form } = args;
  const supabase = createServerSupabase();
  const { data, error } = await supabase
    .from(TABLE)
    .insert({
      org_id: orgId, client_id: clientId, category_id: form.categoryId, name: form.name, product_type: form.productType,
      pictures: form.pictures, details: form.details, page_url: form.page?.url ?? null, page_job_id: form.page?.jobId ?? null,
      created_by: userId, updated_by: userId,
    })
    .select("id")
    .single();
  if (error) fail(error);
  return (data as { id: string }).id;
}

/** Saves a product's changes. The category is never written: it is fixed once the product exists.
 *  False when the product is not this brand's. */
export async function saveClientProduct(args: { clientId: string; productId: string; userId: string; form: ProductForm }): Promise<boolean> {
  const { clientId, productId, userId, form } = args;
  const supabase = createServerSupabase();
  const { data, error } = await supabase
    .from(TABLE)
    .update({
      name: form.name, product_type: form.productType, pictures: form.pictures, details: form.details,
      page_url: form.page?.url ?? null, page_job_id: form.page?.jobId ?? null,
      updated_by: userId, updated_at: new Date().toISOString(),
    })
    .eq("id", productId)
    .eq("client_id", clientId)
    .select("id")
    .maybeSingle();
  if (error) fail(error);
  return !!data;
}
