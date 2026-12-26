import { notFound } from "next/navigation";
import * as z from "zod";
import { loadClientPage } from "@/lib/permissions/page";
import { accessOf } from "@/lib/permissions/server";
import { getClientProduct } from "@/lib/db/products";
import { listBatch, listConceptsOfCategory } from "@/lib/db/reels";
import { getTemplateCategoryOnly } from "@/lib/db/templates";
import { conceptsForProduct } from "@/lib/reels/rules";
import { ScriptBreadcrumb } from "@/components/scripts/script-breadcrumb";
import { ConceptIdeas } from "@/components/template-reels/ideas/concept-ideas";
import { TemplateSteps } from "@/components/template-reels/template-steps";

export const dynamic = "force-dynamic";

const isUuid = (v: unknown): v is string => typeof v === "string" && z.uuid().safeParse(v).success;

/** Step 2 of a reel from a template: the concepts that suit this product, and ideas for one of
 *  them. `?batch=` is a page of reels already started, which the new ones join. */
export default async function IdeasPage({ params, searchParams }: {
  params: Promise<{ id: string; productId: string }>;
  searchParams: Promise<{ batch?: string | string[] }>;
}) {
  const [{ id, productId }, { batch }] = await Promise.all([params, searchParams]); // `id` is the client slug
  const { client, caller } = await loadClientPage(id, "view");
  if (!isUuid(productId)) notFound();

  // Only this client's product, and only this client's page of reels: another brand's id finds nothing.
  const [product, onPage] = await Promise.all([
    getClientProduct(client.id, productId),
    isUuid(batch) ? listBatch(client.id, batch) : [],
  ]);
  if (!product) notFound();
  const [category, concepts] = await Promise.all([getTemplateCategoryOnly(product.categoryId), listConceptsOfCategory(product.categoryId)]);
  const batchId = onPage.length > 0 ? onPage[0].batchId : null;
  const spent = onPage.reduce((sum, reel) => sum + reel.credits, 0);

  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-6 py-8">
      <ScriptBreadcrumb client={client} title={product.name} />
      {category?.active ? (
        <ConceptIdeas
          clientId={client.id}
          clientSlug={client.slug}
          product={product}
          category={category}
          concepts={conceptsForProduct(concepts, product.productType)}
          // Concepts are added in Admin, which only a platform admin can open: nobody else is sent there.
          conceptsHref={accessOf(caller).isSuperAdmin ? `/admin/templates/${category.id}` : null}
          batchId={batchId}
          spent={spent}
        />
      ) : (
        <div className="flex flex-col gap-6">
          <TemplateSteps current={1} />
          <p className="text-foreground/80">This product&apos;s category isn&apos;t available yet.</p>
        </div>
      )}
    </main>
  );
}
