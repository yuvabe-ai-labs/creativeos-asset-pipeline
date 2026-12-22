import { requireSuperAdmin } from "@/lib/auth/require-super-admin";
import { listTemplateCategories } from "@/lib/db/templates";
import { TemplatesList } from "@/components/admin/templates/templates-list";
import { adminPageClass } from "@/components/admin/admin-page";

export const dynamic = "force-dynamic";
export const metadata = { title: "Templates — Admin" };

// Admin › Templates (D649, D651): the categories reels can be made from. One query.
export default async function AdminTemplatesPage() {
  await requireSuperAdmin();
  const categories = await listTemplateCategories();
  return (
    <main className={adminPageClass("wide")}>
      <div className="mb-6 flex flex-col gap-1.5">
        <h1 className="font-display text-3xl font-semibold tracking-[-0.01em]">Templates</h1>
        <p className="max-w-2xl text-muted-foreground">What each category asks about a product, and the concepts it offers. You set this up one time.</p>
      </div>
      <TemplatesList categories={categories} />
    </main>
  );
}
