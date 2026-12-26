import { notFound, redirect } from "next/navigation";
import * as z from "zod";
import { loadClientPage } from "@/lib/permissions/page";
import { reelsPath } from "@/lib/reels/constants";

export const dynamic = "force-dynamic";

/** The clips once had a page of their own. A reel's clip is now on its board (D716), so an address
 *  kept from before opens the boards. */
export default async function MakingReelsPage({ params }: { params: Promise<{ id: string; batchId: string }> }) {
  const { id, batchId } = await params; // `id` is the client slug
  const { client } = await loadClientPage(id, "view");
  if (!z.uuid().safeParse(batchId).success) notFound();
  redirect(reelsPath(client.slug, batchId));
}
