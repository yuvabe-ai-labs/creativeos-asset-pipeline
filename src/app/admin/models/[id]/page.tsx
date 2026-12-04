import { requireSuperAdmin } from "@/lib/auth/require-super-admin";
import { ModelDetail } from "@/components/admin/models/model-detail";

export const dynamic = "force-dynamic";
export const metadata = { title: "Model — Admin" };

export default async function AdminModelPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ change?: string | string[] }>;
}) {
  const caller = await requireSuperAdmin();
  const id = decodeURIComponent((await params).id);
  // "?change=1": the models list's Add prices and Review open the change-prices flow.
  const openChange = (await searchParams).change === "1";
  return <ModelDetail id={id} callerId={caller.userId} openChange={openChange} />;
}
