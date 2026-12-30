import "server-only";
import { resolveDisplayNames } from "@/lib/db/profiles";
import { PRODUCT_PAGE_JOB_KIND, PRODUCT_READ_JOB_KIND } from "@/lib/products/constants";
import { PRODUCT_PROGRESS_WINDOW_MS, productsInProgress, type ProductInProgress, type ProductJob, type SavedPage } from "@/lib/products/progress";
import { createServerSupabase } from "@/lib/supabase/server";

// The products being added, for the Reels list. A fixed number of reads whatever the number of
// rows: the jobs, then the brands' saved products, the brands and the names together. A job's
// result is never read here (a page read's result holds the page's words, performance rule 8).
// The jobs are always asked for by brand, which is what their index starts with (client_id, kind,
// created_at): for the whole agency its brands are read first (performance rule 9).

const JOB_COLUMNS = "id, client_id, kind, status, phase_message, error, input, created_by, created_at, updated_at";
/** More than a day of one agency's product reads will ever hold. */
const JOBS_MAX = 200;

/** `clientIds` null means every brand of the agency; an empty list means none, and asks nothing.
 *  A failed read throws: it is never "nothing is being added" (performance rule 13). */
export async function listProductsInProgress(args: { clientIds: string[] | null; orgId: string }): Promise<ProductInProgress[]> {
  const { orgId } = args;
  if (args.clientIds && args.clientIds.length === 0) return [];
  const supabase = createServerSupabase();
  const now = Date.now();
  let clientIds = args.clientIds;
  if (!clientIds) {
    const { data: all, error: failed } = await supabase.from("clients").select("id").eq("org_id", orgId);
    if (failed) throw failed;
    clientIds = ((all ?? []) as Array<{ id: string }>).map((c) => c.id);
    if (clientIds.length === 0) return [];
  }
  const { data, error } = await supabase.from("background_jobs").select(JOB_COLUMNS).eq("org_id", orgId)
    .in("client_id", clientIds).in("kind", [PRODUCT_PAGE_JOB_KIND, PRODUCT_READ_JOB_KIND])
    .gte("created_at", new Date(now - PRODUCT_PROGRESS_WINDOW_MS).toISOString())
    .order("created_at", { ascending: false }).limit(JOBS_MAX);
  if (error) throw error;
  const jobs = (data ?? []) as ProductJob[];
  const brandIds = [...new Set(jobs.flatMap((j) => (j.kind === PRODUCT_PAGE_JOB_KIND && j.client_id ? [j.client_id] : [])))];
  if (brandIds.length === 0) return [];

  const [saved, brands, names] = await Promise.all([
    supabase.from("client_products").select("client_id, page_url, page_job_id, created_at").in("client_id", brandIds)
      .then(({ data: found, error: failed }) => {
        if (failed) throw failed;
        return (found ?? []) as SavedPage[];
      }),
    supabase.from("clients").select("id, name, slug").in("id", brandIds).then(({ data: found, error: failed }) => {
      if (failed) throw failed;
      return new Map(((found ?? []) as Array<{ id: string; name: string; slug: string }>).map((c) => [c.id, { name: c.name, slug: c.slug }]));
    }),
    resolveDisplayNames(orgId, [...new Set(jobs.flatMap((j) => (j.created_by ? [j.created_by] : [])))]),
  ]);
  return productsInProgress({ jobs, saved, brands, names, now });
}
