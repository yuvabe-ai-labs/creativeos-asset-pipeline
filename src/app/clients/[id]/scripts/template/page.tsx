import { redirect } from "next/navigation";
import { loadClientPage } from "@/lib/permissions/page";
import { redirectUnlessKbReady } from "@/lib/clients/kb-gate";
import { scriptsLocked } from "@/lib/journey/stages";
import { listActiveTemplateCategories } from "@/lib/db/templates";
import { listClientProducts } from "@/lib/db/products";
import { ScriptBreadcrumb } from "@/components/scripts/script-breadcrumb";
import { AddProduct } from "@/components/template-reels/add-product";
import { TemplatesNotSetUp } from "@/components/template-reels/templates-not-set-up";

export const dynamic = "force-dynamic";

/** Step 1 of a reel from a template: Add a product (template reels, slice 2). `?job=` carries the
 *  reading of its pictures. */
export default async function AddProductPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params; // `id` is the client slug
  const { client } = await loadClientPage(id, "view");
  redirectUnlessKbReady(client);
  // From a template follows New script: while new scripts wait, so does this.
  if (scriptsLocked(client)) redirect(`/clients/${client.slug}/scripts`);

  const [categories, products] = await Promise.all([listActiveTemplateCategories(), listClientProducts(client.id)]);

  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-6 py-8">
      <ScriptBreadcrumb client={client} title="Add a product" />
      {categories.length === 0 ? (
        <TemplatesNotSetUp clientSlug={client.slug} />
      ) : (
        <AddProduct
          clientId={client.id}
          clientSlug={client.slug}
          clientName={client.name}
          categories={categories}
          product={null}
          hasProducts={products.length > 0}
        />
      )}
    </main>
  );
}
