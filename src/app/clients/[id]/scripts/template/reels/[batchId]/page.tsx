import { notFound } from "next/navigation";
import * as z from "zod";
import { loadClientPage } from "@/lib/permissions/page";
import { listBatch } from "@/lib/db/reels";
import { ScriptBreadcrumb } from "@/components/scripts/script-breadcrumb";
import { RoughBoards } from "@/components/template-reels/board/rough-boards";

export const dynamic = "force-dynamic";

/** Step 3 of a reel from a template: the rough boards of the reels started together. */
export default async function RoughBoardsPage({ params }: { params: Promise<{ id: string; batchId: string }> }) {
  const { id, batchId } = await params; // `id` is the client slug
  const { client } = await loadClientPage(id, "view");
  if (!z.uuid().safeParse(batchId).success) notFound();

  // Only this client's reels: another brand's page finds nothing.
  const reels = await listBatch(client.id, batchId);
  if (reels.length === 0) notFound();

  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-6 py-8">
      <ScriptBreadcrumb client={client} title={reels[0].productName} />
      <RoughBoards clientId={client.id} clientSlug={client.slug} batchId={batchId} initial={reels} />
    </main>
  );
}
