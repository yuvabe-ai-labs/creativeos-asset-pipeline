import { notFound, redirect } from "next/navigation";
import * as z from "zod";
import { loadClientPage } from "@/lib/permissions/page";
import { redirectUnlessKbReady } from "@/lib/clients/kb-gate";
import { scriptsLocked } from "@/lib/journey/stages";
import { getTemplateCategoryOnly, listActiveTemplateCategories } from "@/lib/db/templates";
import { productCategoryToLoad } from "@/lib/products/read/view";
import { getClientProduct } from "@/lib/db/products";
import { ScriptBreadcrumb } from "@/components/scripts/script-breadcrumb";
import { AddProduct } from "@/components/template-reels/add-product";
import { TemplatesNotSetUp } from "@/components/template-reels/templates-not-set-up";

export const dynamic = "force-dynamic";

/** A saved product on step 1 of a reel from a template: the same screen, with Save changes. */
export default async function ProductPage({ params }: { params: Promise<{ id: string; productId: string }> }) {
  const { id, productId } = await params; // `id` is the client slug
  const { client } = await loadClientPage(id, "view");
  redirectUnlessKbReady(client);
  if (scriptsLocked(client)) redirect(`/clients/${client.slug}/scripts`);
  if (!z.uuid().safeParse(productId).success) notFound();

  // Only this client's product: another brand's id finds nothing.
  const [active, product] = await Promise.all([listActiveTemplateCategories(), getClientProduct(client.id, productId)]);
  if (!product) notFound();
  // A product whose category has since been switched off still shows its details: one more query,
  // only then.
  const ownId = productCategoryToLoad(active, product.categoryId);
  const own = ownId ? await getTemplateCategoryOnly(ownId) : null;
  const categories = own ? [...active, own] : active;

  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-6 py-8">
      <ScriptBreadcrumb client={client} title={product.name} />
      {active.length === 0 ? (
        <TemplatesNotSetUp clientSlug={client.slug} />
      ) : (
        // Keyed by the product, so choosing another one starts its form afresh.
        <AddProduct
          key={product.id}
          clientId={client.id}
          clientSlug={client.slug}
          clientName={client.name}
          categories={categories}
          product={product}
          hasProducts
        />
      )}
    </main>
  );
}
