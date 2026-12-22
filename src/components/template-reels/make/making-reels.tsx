"use client";

import { useCan } from "@/components/permissions/use-can";
import { useBatch, useClipModels } from "@/hooks/queries/reels";
import { latestClip } from "@/lib/reels/rules";
import type { Reel } from "@/lib/reels/schema";
import { ReelCostLine } from "../reel-cost-line";
import { TemplateSteps } from "../template-steps";
import { ClipCard } from "./clip-card";

/** Step 4 of a reel from a template (board 4a): the clips of the reels started together, one card
 *  per reel that has a clip. The same one read as the boards, followed while a clip is being made. */
export function MakingReels({ clientId, clientSlug, batchId, initial }: { clientId: string; clientSlug: string; batchId: string; initial: Reel[] }) {
  const reels = useBatch(clientId, batchId, initial).data ?? initial;
  const models = useClipModels();
  const mayGenerate = useCan("generate", clientId);
  const spent = reels.reduce((sum, r) => sum + r.credits, 0);
  // A reel keeps its number from the boards page, so Reel 2 is the same reel on both.
  const numbered = reels.map((reel, i) => ({ reel, number: i + 1 })).filter(({ reel }) => reel.clips.length > 0);

  return (
    <div className="animate-rise flex flex-col gap-6">
      <TemplateSteps current={3} />
      <div className="flex flex-col gap-1.5">
        <h1 className="font-display text-3xl font-semibold tracking-[-0.01em]">Making the reels</h1>
        <p className="max-w-2xl text-muted-foreground">You can leave this page. Every reel stays in the Reels list.</p>
      </div>

      <div className="grid items-start gap-[1.125rem] md:grid-cols-2 lg:grid-cols-3">
        {numbered.map(({ reel, number }) => (
          <ClipCard
            key={`${reel.id}:${latestClip(reel.clips)?.id}`}
            reel={reel} number={number} clientId={clientId} clientSlug={clientSlug} batchId={batchId} models={models} mayGenerate={mayGenerate}
          />
        ))}
      </div>

      <ReelCostLine spent={spent} next={null} nextLabel={null} />
    </div>
  );
}
