"use client";

import { ImageOff } from "lucide-react";
import { AvatarCreditCost } from "@/components/avatars/avatar-credit-cost";
import { GatedButton } from "@/components/permissions/gated-button";
import { Skeleton } from "@/components/ui/skeleton";
import { PanelImage } from "@/components/visualise/panel-image";
import type { ReelShot } from "@/lib/reels/schema";

/** What the button under a sketch says: a failed sketch is tried again, a shot never drawn is drawn. */
function drawLabel(status: ReelShot["sketch"]["status"]): string {
  return status === "failed" ? "Try again" : status === "none" ? "Draw" : "Redraw";
}

/** A shot's rough sketch, upright: the picture, a skeleton while it is drawn, or why it failed.
 *  With `onRedraw` it carries the button that draws it again, with its cost. */
export function ShotSketch({ shot, number, busy, perSketch, mayGenerate, onRedraw }: {
  shot: ReelShot;
  number: number;
  /** The reel is being written or drawn: nothing more can be started on it. */
  busy: boolean;
  perSketch: number | null;
  mayGenerate: boolean;
  onRedraw?: () => void;
}) {
  const { status, url, error } = shot.sketch;
  const waiting = status === "drawing" || (busy && status === "none");

  return (
    <div className="flex w-[150px] flex-none flex-col gap-2">
      <div className="relative aspect-[9/16] w-full overflow-hidden rounded-lg border bg-muted">
        {waiting ? (
          <Skeleton className="absolute inset-0 rounded-none" />
        ) : status === "ready" && url ? (
          <PanelImage src={url} alt={`Sketch of shot ${number}`} />
        ) : (
          <span className="absolute inset-0 flex flex-col items-center justify-center gap-2 p-3 text-center text-xs text-muted-foreground">
            <ImageOff className="size-5" strokeWidth={1.5} aria-hidden />
            {status === "failed" ? error ?? "This sketch could not be drawn." : "No sketch yet"}
          </span>
        )}
      </div>
      {onRedraw && (
        <GatedButton allowed={mayGenerate} variant="outline" size="xs" disabled={busy || perSketch === null} onClick={onRedraw} triggerClassName="block" className="w-full">
          {drawLabel(status)}
          {perSketch !== null && <span aria-hidden>·</span>}
          <AvatarCreditCost credits={perSketch} />
          {perSketch !== null && "credits"}
        </GatedButton>
      )}
    </div>
  );
}
