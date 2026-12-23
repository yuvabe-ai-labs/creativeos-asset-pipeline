import { loadClientPage } from "@/lib/permissions/page";
import { listScriptDeleteBlocks, listScripts } from "@/lib/db/scripts";
import { listUnwrittenScripts } from "@/lib/db/script-generate";
import { listFeedbackCounts } from "@/lib/db/script-reviews";
import { listActiveTemplateCategories } from "@/lib/db/templates";
import { listReelRows } from "@/lib/db/reels";
import { sumScriptingCredits } from "@/lib/db/generations";
import { scriptsLocked } from "@/lib/journey/stages";
import { ScriptsLibrary } from "@/components/scripts/scripts-library";

export const dynamic = "force-dynamic";

export default async function ScriptsPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ tab?: string | string[] }> }) {
  const [{ id }, { tab }] = await Promise.all([params, searchParams]); // `id` is the client slug
  const { client, caller, effectiveOrgId } = await loadClientPage(id, "view");
  // D681: the Scripts page opens without a brand KB, for now. Writing a script still needs it
  // (the scripts route refuses).

  const [byReel, unwritten, feedback, deleteBlocks, categories, reels, scriptingCredits] = await Promise.all([
    // The Reels tab's rows, with the page's other reads: one list read, whatever the number of reels.
    listScripts(client.id), listUnwrittenScripts(client.id), listFeedbackCounts(client.id), listScriptDeleteBlocks(client.id),
    listActiveTemplateCategories(),
    listReelRows({ clientIds: [client.id], orgId: effectiveOrgId, userId: caller.userId }),
    // D653 — the brand's scripting spend. A failed read hides the figure; it never fails the page.
    sumScriptingCredits(client.id).catch((e) => {
      console.error("[scripting-credits]", e instanceof Error ? e.message : e);
      return 0;
    }),
  ]);
  // The library shows the newest script first. listScripts keeps reel order for its other readers
  // (the canvas gallery, the copilot's context).
  const scripts = [...byReel].sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-6 pb-12 pt-4">
      <ScriptsLibrary clientId={client.id} clientName={client.name} clientSlug={client.slug} scripts={scripts} unwritten={unwritten} feedback={feedback} deleteBlocks={deleteBlocks} scriptingCredits={scriptingCredits} locked={scriptsLocked(client)} templates={categories.length > 0} reels={reels} initialTab={tab === "reels" ? "reels" : "scripts"} />
    </main>
  );
}
