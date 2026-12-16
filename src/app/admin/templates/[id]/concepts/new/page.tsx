import { notFound } from "next/navigation";
import { requireSuperAdmin } from "@/lib/auth/require-super-admin";
import { getTemplateCategory } from "@/lib/db/templates";
import { TEMPLATES_PAGE } from "@/lib/templates/constants";
import { ConceptEditor } from "@/components/admin/templates/concept-editor";
import { TemplatesCrumbs } from "@/components/admin/templates/templates-crumbs";
import { adminPageClass } from "@/components/admin/admin-page";

export const dynamic = "force-dynamic";
export const metadata = { title: "New concept — Admin" };

// Admin › Templates › a category › a new concept, added from one video (D650).
export default async function NewTemplateConceptPage({ params }: { params: Promise<{ id: string }> }) {
  await requireSuperAdmin();
  const { id } = await params;
  const found = await getTemplateCategory(id);
  if (!found) notFound();
  return (
    <main className={adminPageClass("wide")}>
      <TemplatesCrumbs items={[{ label: found.category.name, href: `${TEMPLATES_PAGE}/${id}` }, { label: "New concept" }]} />
      <ConceptEditor category={found.category} concept={null} />
    </main>
  );
}
