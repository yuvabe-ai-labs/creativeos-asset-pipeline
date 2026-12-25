"use client";

import Link from "next/link";
import { Trash2 } from "lucide-react";
import { AvatarCreditCost } from "@/components/avatars/avatar-credit-cost";
import { GatedButton } from "@/components/permissions/gated-button";
import { Button } from "@/components/ui/button";
import type { Reel } from "@/lib/reels/schema";

export const REMOVE_OFF_REASON = "Removing is turned off for you. Ask your agency owner.";
const BUSY_REASON = "Wait until this reel is drawn.";

/** A reel's card header (board 3a): what the reel is, what it has cost, and its three controls;
 *  while its clip is made, only the link to where it is being made. */
export function ReelBoardHeader({ reel, number, open, onToggle, busy, making, makeHref, boardCost, mayGenerate, mayRemove, removing, onRedrawBoard, onRemove }: {
  reel: Reel;
  number: number;
  open: boolean;
  onToggle: () => void;
  busy: boolean;
  /** Its clip is being made: the three controls give way to Making the clip. */
  making: boolean;
  makeHref: string;
  /** What Redraw board costs; null while a sketch's price is not known. */
  boardCost: number | null;
  mayGenerate: boolean;
  mayRemove: boolean;
  removing: boolean;
  onRedrawBoard: () => void;
  onRemove: () => void;
}) {
  const seconds = reel.shots.reduce((sum, s) => sum + s.text.seconds, 0);
  const facts = [`Reel ${number}`, reel.conceptName, ...(seconds > 0 ? [`${seconds} s`] : []), `${reel.shots.length} shots`, reel.place];

  return (
    <header className="flex flex-wrap items-start justify-between gap-3">
      <div className="flex min-w-0 flex-col gap-1">
        <p className="flex flex-wrap items-center gap-x-3 text-[0.8125rem] text-muted-foreground">
          <span>{facts.join(" · ")}</span>
          <span className="inline-flex items-center gap-1" title="Spent on this reel so far"><AvatarCreditCost credits={reel.credits} /> <span className="sr-only">credits spent so far</span></span>
        </p>
        <h2 className="font-display text-xl font-semibold">{reel.title}</h2>
      </div>
      {making ? (
        <Button variant="outline" size="sm" nativeButton={false} render={<Link href={makeHref} />}>Making the clip</Button>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          {/* The link that said "Making the clip" stays once it is made: it is the way to the clip. */}
          {reel.clips.length > 0 && (
            <Button variant="outline" size="sm" nativeButton={false} render={<Link href={makeHref} />}>See the clip</Button>
          )}
          <Button variant="link" size="sm" aria-expanded={open} onClick={onToggle}>{open ? "Hide shot details" : "Show shot details"}</Button>
          <GatedButton allowed={mayGenerate} variant="outline" size="sm" disabled={busy || boardCost === null} onClick={onRedrawBoard}>
            Redraw board
            {boardCost !== null && <span aria-hidden>·</span>}
            <AvatarCreditCost credits={boardCost} />
            {boardCost !== null && "credits"}
          </GatedButton>
          <GatedButton
            allowed={mayRemove}
            offReason={REMOVE_OFF_REASON}
            variant="outline"
            size="icon"
            aria-label="Remove this reel"
            disabled={busy || removing}
            disabledReason={busy ? BUSY_REASON : null}
            onClick={onRemove}
          >
            <Trash2 strokeWidth={1.5} />
          </GatedButton>
        </div>
      )}
    </header>
  );
}
