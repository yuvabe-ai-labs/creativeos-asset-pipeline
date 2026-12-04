import { requireSuperAdmin } from "@/lib/auth/require-super-admin";
import { adminModelsList } from "@/lib/admin/models-data";
import { firstModelId } from "@/lib/admin/models-browse";
import { ModelDetail } from "@/components/admin/models/model-detail";

export const dynamic = "force-dynamic";
export const metadata = { title: "Models — Admin" };

/** /admin/models shows the first model of the first kind in place, with no redirect, so the page fills on the first load. */
export default async function AdminModelsPage() {
  const caller = await requireSuperAdmin();
  const id = firstModelId((await adminModelsList()).rows);
  if (!id) return <p className="py-16 text-center text-sm text-muted-foreground">No models yet.</p>;
  return <ModelDetail id={id} callerId={caller.userId} />;
}
