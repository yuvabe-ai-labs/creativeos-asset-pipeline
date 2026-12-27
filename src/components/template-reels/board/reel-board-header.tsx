"use client";

import { Trash2 } from "lucide-react";
import { AvatarCreditCost } from "@/components/avatars/avatar-credit-cost";
import { GatedButton } from "@/components/permissions/gated-button";
import { Button } from "@/components/ui/button";
import type { Reel } from "@/lib/reels/schema";

export const REMOVE_OFF_REASON = "Removing is turned off for you. Ask your agency owner.";
const BUSY_REASON = "Wait until this reel is finished.";

/** A reel's card header (board 3a): what the reel is, what it has cost, and its three controls.
 *  They stay while its clip is made (the clip is on the board itself), off until it is over. */
export function ReelBoardHeader({ reel, number, open, onToggle, busy, boardCost, mayGenerate, mayRemove, removing, canRewrite, rewriting, onRewrite, onRedrawBoard, onRemove }: {
  reel: Reel;
  number: number;
  open: boolean;
  onToggle: () => void;
  busy: boolean;
  /** What Redraw board costs; null while a sketch's price is not known. */
  boardCost: number | null;
  mayGenerate: boolean;
  mayRemove: boolean;
  removing: boolean;
  /** The lines can be rewritten to fit the shots: nothing is being saved and no clip is made. */
  canRewrite: boolean;
  rewriting: boolean;
  onRewrite: () => void;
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
      <div className="flex flex-wrap items-center gap-2">
          <Button variant="link" size="sm" aria-expanded={open} onClick={onToggle}>{open ? "Hide shot details" : "Show shot details"}</Button>
          {reel.status === "ready" && (
            <GatedButton allowed={mayGenerate} variant="outline" size="sm" disabled={busy || !canRewrite} onClick={onRewrite}>
              {rewriting ? "Rewriting the lines…" : "Rewrite the lines to fit"}
            </GatedButton>
          )}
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
    </header>
  );
}
