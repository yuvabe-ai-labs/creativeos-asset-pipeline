import { loadClientPage } from "@/lib/permissions/page";
import { listActiveTemplateCategories } from "@/lib/db/templates";
import { clientHasProducts } from "@/lib/db/products";
import { ScriptBreadcrumb } from "@/components/scripts/script-breadcrumb";
import { AddProduct } from "@/components/template-reels/add-product";
import { TemplatesNotSetUp } from "@/components/template-reels/templates-not-set-up";

export const dynamic = "force-dynamic";

/** Step 1 of a reel from a template: Add a product (template reels, slice 2). `?job=` carries the
 *  reading of its details and `?page=` the read of its page. */
export default async function AddProductPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params; // `id` is the client slug
  const { client } = await loadClientPage(id, "view");
  // D681: no brand KB and no market research is needed here, for now. A product's details come
  // from its own page and pictures.

  const [categories, hasProducts] = await Promise.all([listActiveTemplateCategories(), clientHasProducts(client.id)]);

  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-6 py-8">
      <ScriptBreadcrumb client={client} title="From a template" />
      {categories.length === 0 ? (
        <TemplatesNotSetUp clientSlug={client.slug} />
      ) : (
        <AddProduct
          clientId={client.id}
          clientSlug={client.slug}
          clientName={client.name}
          categories={categories}
          product={null}
          hasProducts={hasProducts}
        />
      )}
    </main>
  );
}
