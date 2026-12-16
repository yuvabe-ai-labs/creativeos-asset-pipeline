import { notFound } from "next/navigation";
import { requireSuperAdmin } from "@/lib/auth/require-super-admin";
import { getTemplateCategory } from "@/lib/db/templates";
import { TEMPLATES_PAGE } from "@/lib/templates/constants";
import { ConceptEditor } from "@/components/admin/templates/concept-editor";
import { TemplatesCrumbs } from "@/components/admin/templates/templates-crumbs";
import { adminPageClass } from "@/components/admin/admin-page";

export const dynamic = "force-dynamic";
export const metadata = { title: "Concept — Admin" };

// Admin › Templates › a category › one of its concepts. One query: the category comes with its concepts.
export default async function TemplateConceptPage({ params }: { params: Promise<{ id: string; conceptId: string }> }) {
  await requireSuperAdmin();
  const { id, conceptId } = await params;
  const found = await getTemplateCategory(id);
  const concept = found?.concepts.find((c) => c.id === conceptId);
  if (!found || !concept) notFound();
  return (
    <main className={adminPageClass("wide")}>
      <TemplatesCrumbs items={[{ label: found.category.name, href: `${TEMPLATES_PAGE}/${id}` }, { label: concept.name }]} />
      <ConceptEditor category={found.category} concept={concept} />
    </main>
  );
}
