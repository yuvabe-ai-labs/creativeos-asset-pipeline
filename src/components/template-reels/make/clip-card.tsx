"use client";

import { useState } from "react";
import Link from "next/link";
import { AvatarCreditCost } from "@/components/avatars/avatar-credit-cost";
import { GatedButton } from "@/components/permissions/gated-button";
import { Button } from "@/components/ui/button";
import type { ClipModelOption } from "@/hooks/queries/reels";
import { CLIP_SHAPES } from "@/lib/reels/clip/models";
import { CLIP_STATE_LABEL, reelsPath } from "@/lib/reels/constants";
import type { Reel, ReelClip } from "@/lib/reels/schema";
import { ClipPlayer } from "./clip-player";
import { clipView } from "./use-clip-view";
import { useMakeIt } from "./use-make-it";

/** One reel on the clips page (board 4a): its clip being made, made (with its versions), or failed
 *  with Try again. Its page keys it by the reel's last clip, so a new clip opens on the newest
 *  version and Try again starts from that clip's model, shape, avatar and pictures. Asks for nothing. */
export function ClipCard({ reel, number, clientId, clientSlug, batchId, models, mayGenerate }: {
  reel: Reel;
  /** Its place on the page, from 1. */
  number: number;
  clientId: string;
  clientSlug: string;
  batchId: string;
  /** The clip models, read once for the page. */
  models: readonly ClipModelOption[];
  mayGenerate: boolean;
}) {
  const [viewedId, setViewedId] = useState<string | null>(null);
  const view = clipView(reel, viewedId);
  // Try again sends the failed clip's own choices. The page reads no avatar list (its one read is the
  // reels), so the list is "not known" and the clip's avatar is kept; the server checks it is the brand's.
  const again = useMakeIt(reel, clientId, batchId, undefined);
  const { state, shown, newest } = view;

  // The clip on screen: the one being made, else the ready one viewed, else the failed one.
  const onScreen: ReelClip | null = state === "making" ? newest : shown ?? newest;
  const made = onScreen
    ? [models.find((m) => m.id === onScreen.modelId)?.label, CLIP_SHAPES.find((s) => s.id === onScreen.shape)?.label].filter(Boolean).join(" · ")
    : "";
  return (
    <section id={`reel-${reel.id}`} aria-label={reel.title} className="flex scroll-mt-6 flex-col gap-3.5 rounded-xl border bg-card p-[1.125rem] shadow-card">
      <div className="flex flex-col gap-0.5">
        <span className="text-xs font-semibold text-muted-foreground">{[`Reel ${number}`, reel.conceptName, reel.place].join(" · ")}</span>
        <h2 className="font-display text-lg leading-tight font-semibold">{reel.title}</h2>
        {made && <span className="text-[0.8125rem] text-foreground/80">{made}</span>}
      </div>

      {state === "making" ? (
        <p aria-live="polite" className="rounded-lg bg-primary/5 px-3 py-2 text-sm font-semibold text-primary">{CLIP_STATE_LABEL.making}</p>
      ) : state === "failed" ? (
        <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm font-semibold text-destructive-text">{newest?.error ?? CLIP_STATE_LABEL.failed}</p>
      ) : (
        <p className="rounded-lg bg-muted px-3 py-2 text-sm font-semibold">{CLIP_STATE_LABEL.ready} · version {shown?.version}</p>
      )}

      <ClipPlayer view={view} onView={setViewedId} conceptClipUrl={reel.conceptClipUrl} className="min-h-[380px]" />

      <div className="flex min-h-10 flex-wrap items-center justify-end gap-2 border-t pt-3">
        {(state === "ready" || state === "failed") && (
          <Button variant="outline" nativeButton={false} render={<Link href={reelsPath(clientSlug, batchId, reel.id)} />}>
            {state === "ready" ? "Make it again" : "Open board"}
          </Button>
        )}
        {state === "failed" && (
          <GatedButton
            allowed={mayGenerate}
            disabled={again.makeReason !== null || again.making}
            disabledReason={again.makeReason}
            onClick={again.make}
          >
            Try again
            {again.cost !== null && <span aria-hidden>·</span>}
            <AvatarCreditCost credits={again.cost} />
            {again.cost !== null && "credits"}
          </GatedButton>
        )}
      </div>
    </section>
  );
}
