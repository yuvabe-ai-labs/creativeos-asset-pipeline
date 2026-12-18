import { notFound } from "next/navigation";
import { requireSuperAdmin } from "@/lib/auth/require-super-admin";
import { getTemplateCategory } from "@/lib/db/templates";
import { CategoryEditor } from "@/components/admin/templates/category-editor";
import { ConceptsSection } from "@/components/admin/templates/concepts-section";
import { TemplatesCrumbs } from "@/components/admin/templates/templates-crumbs";
import { adminPageClass } from "@/components/admin/admin-page";

export const dynamic = "force-dynamic";
export const metadata = { title: "Templates — Admin" };

// Admin › Templates › a category (D649, D651): its product details, its rules, and its concepts.
// One query. The editor is remounted when the saved list changes, so a detail added a moment ago
// carries the key the server gave it.
export default async function AdminTemplateCategoryPage({ params }: { params: Promise<{ id: string }> }) {
  await requireSuperAdmin();
  const { id } = await params;
  const found = await getTemplateCategory(id);
  if (!found) notFound();
  const { category, concepts } = found;
  return (
    <main className={adminPageClass("wide")}>
      <TemplatesCrumbs items={[{ label: category.name }]} />
      <div className="mb-5 flex flex-col gap-1">
        <h1 className="font-display text-2xl font-semibold tracking-tight">{category.name}</h1>
        <p className="text-sm text-muted-foreground">
          A one-time setup: the product details and rules for {category.name}, and the concepts it offers. People making reels choose from these and can&apos;t change them. Changes apply to what&apos;s made after them.
        </p>
      </div>
      <div className="flex flex-col gap-4">
        <CategoryEditor key={category.fields.map((f) => f.key).join(",")} category={category} conceptCount={concepts.length} />
        <ConceptsSection category={category} concepts={concepts} />
      </div>
    </main>
  );
}
