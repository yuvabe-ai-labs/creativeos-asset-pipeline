"use client";

import Link from "next/link";
import { Button } from "@/components/ui/button";
import { useAvatars } from "@/hooks/queries/avatars";
import { useBatch, useSketchCredits } from "@/hooks/queries/reels";
import { REEL_LIMITS, ideasPath } from "@/lib/reels/constants";
import type { Avatar } from "@/lib/avatars/schema";
import type { Reel } from "@/lib/reels/schema";
import { ReelCostLine } from "../reel-cost-line";
import { TemplateSteps } from "../template-steps";
import { ReelBoard } from "./reel-board";

const NO_AVATARS: Avatar[] = [];

/** Step 3 of a reel from a template (board 3a): the reels started together, each on its own card.
 *  One read for the whole page, followed while anything on it is being written or drawn. */
export function RoughBoards({ clientId, clientSlug, batchId, initial }: { clientId: string; clientSlug: string; batchId: string; initial: Reel[] }) {
  const reels = useBatch(clientId, batchId, initial).data ?? initial;
  // Every reel of a page is of one product, so one price serves them all.
  const perSketch = useSketchCredits(reels[0]?.pictureCount ?? initial[0]?.pictureCount ?? 0);
  const spent = reels.reduce((sum, r) => sum + r.credits, 0);
  const productId = reels[0]?.productId ?? initial[0]?.productId;
  // One read of the brand's avatars for the whole page, never one per reel.
  const avatars = useAvatars(clientId).data ?? NO_AVATARS;

  return (
    <div className="animate-rise flex flex-col gap-6">
      <TemplateSteps current={2} />
      <div className="flex flex-col gap-1.5">
        <h1 className="font-display text-3xl font-semibold tracking-[-0.01em]">Rough boards</h1>
        <p className="max-w-2xl text-muted-foreground">Check each shot and change any word. Redraw a sketch when its words have changed. The sketches are only for seeing the shots: the clip is made from the words, the product&apos;s pictures and the avatar.</p>
      </div>

      {reels.length === 0 ? (
        <p className="text-foreground/80">No reels are left on this page.</p>
      ) : (
        reels.map((reel, i) => <ReelBoard key={reel.id} reel={reel} number={i + 1} clientId={clientId} clientSlug={clientSlug} batchId={batchId} perSketch={perSketch} avatars={avatars} />)
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <ReelCostLine spent={spent} next={null} nextLabel={null} />
        {productId && reels.length < REEL_LIMITS.perPage && (
          <Button variant="outline" nativeButton={false} render={<Link href={`${ideasPath(clientSlug, productId)}?batch=${batchId}`} />}>Other ideas</Button>
        )}
      </div>
    </div>
  );
}
