"use client";

import { useState } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { AvatarCreditCost } from "@/components/avatars/avatar-credit-cost";
import { GatedButton } from "@/components/permissions/gated-button";
import { Button } from "@/components/ui/button";
import type { ClipModelOption } from "@/hooks/queries/reels";
import { CLIP_SHAPES } from "@/lib/reels/clip/models";
import { CLIP_STATE_LABEL, reelsPath } from "@/lib/reels/constants";
import type { Reel, ReelClip } from "@/lib/reels/schema";
import { stepVersionId } from "@/lib/versions/viewing";
import { cn } from "@/lib/utils";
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
  const { state, shown, newest, ready } = view;

  // The clip on screen: the one being made, else the ready one viewed, else the failed one.
  const onScreen: ReelClip | null = state === "making" ? newest : shown ?? newest;
  const wide = onScreen?.shape === "16:9";
  const made = onScreen
    ? [models.find((m) => m.id === onScreen.modelId)?.label, CLIP_SHAPES.find((s) => s.id === onScreen.shape)?.label].filter(Boolean).join(" · ")
    : "";
  const video = state !== "making" ? shown : null;
  // Versions are stepped newest first.
  const newestFirst = [...ready].reverse();
  const step = (delta: 1 | -1) => setViewedId(stepVersionId(newestFirst, shown?.id ?? null, delta));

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

      <div className="flex min-h-[380px] flex-col justify-center gap-2">
        <div className={cn("relative self-center overflow-hidden rounded-[10px]", wide ? "aspect-video w-full" : "aspect-[9/16] w-[190px]")}>
          {video?.videoUrl ? (
            <video key={video.id} src={video.videoUrl} controls playsInline preload="metadata" aria-label={`Version ${video.version} of this clip`}
              className="size-full bg-foreground/90 object-contain" />
          ) : (
            <div className={cn("flex size-full flex-col justify-between p-2.5",
              state === "making" ? "bg-foreground/80 text-background" : "border border-dashed bg-muted text-muted-foreground")}>
              {onScreen && <span className="self-end rounded-full bg-foreground/45 px-2 text-xs font-semibold text-background tabular-nums">{onScreen.seconds} s</span>}
              <span className={cn("self-center text-center text-[0.8125rem]", state === "making" && "text-background/85")}>
                {state === "making" ? CLIP_STATE_LABEL.making : "No clip yet"}
              </span>
              <span />
            </div>
          )}
        </div>
        {video && ready.length > 1 && (
          <div role="group" aria-label="Versions of this clip" className="flex items-center gap-2 self-center text-xs font-semibold text-foreground/80">
            <Button variant="outline" size="icon-xs" aria-label="Earlier version" disabled={!view.canStep.earlier} onClick={() => step(1)}>
              <ChevronLeft strokeWidth={1.5} />
            </Button>
            <span className="tabular-nums">Version {video.version} of {ready.length}</span>
            <Button variant="outline" size="icon-xs" aria-label="Later version" disabled={!view.canStep.later} onClick={() => step(-1)}>
              <ChevronRight strokeWidth={1.5} />
            </Button>
          </div>
        )}
      </div>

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
