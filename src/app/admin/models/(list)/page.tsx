import { redirect } from "next/navigation";
import { requireSuperAdmin } from "@/lib/auth/require-super-admin";
import { adminModelsList } from "@/lib/admin/models-data";
import { firstModelId } from "@/lib/admin/models-browse";
import { modelHref } from "@/lib/admin/models-list";

export const dynamic = "force-dynamic";
export const metadata = { title: "Models — Admin" };

/** /admin/models opens the first model of the first kind that has one; the layout lists the rest. */
export default async function AdminModelsPage() {
  await requireSuperAdmin();
  const id = firstModelId((await adminModelsList()).rows);
  if (id) redirect(modelHref(id));
  return <p className="py-16 text-center text-sm text-muted-foreground">No models yet.</p>;
}
