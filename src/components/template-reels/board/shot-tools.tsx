"use client";

import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";

/** What a person can do to one shot's place on the board: move it earlier or later, or remove it.
 *  Each is one press, with no question first. Across a row of sketches the arrows point sideways. */
export function ShotTools({ number, first, last, onlyShot, disabled, removeDisabled = disabled, across = false, onMove, onRemove }: {
  /** The shot's place in the list, from 1. */
  number: number;
  first: boolean;
  last: boolean;
  /** The last shot left: a reel can't be without shots. */
  onlyShot: boolean;
  disabled: boolean;
  /** Removing has its own rule: it also works on a board that needs a fix. As `disabled` when not given. */
  removeDisabled?: boolean;
  across?: boolean;
  onMove: (delta: -1 | 1) => void;
  onRemove: () => void;
}) {
  const Earlier = across ? ArrowLeft : ArrowUp;
  const Later = across ? ArrowRight : ArrowDown;
  return (
    <div className="flex flex-none items-center gap-0.5">
      <Button variant="ghost" size="icon-xs" aria-label={`Move shot ${number} earlier`} disabled={disabled || first} onClick={() => onMove(-1)}>
        <Earlier strokeWidth={1.5} />
      </Button>
      <Button variant="ghost" size="icon-xs" aria-label={`Move shot ${number} later`} disabled={disabled || last} onClick={() => onMove(1)}>
        <Later strokeWidth={1.5} />
      </Button>
      <Button variant="ghost" size="icon-xs" aria-label={`Remove shot ${number}`} disabled={removeDisabled || onlyShot} onClick={onRemove}>
        <Trash2 strokeWidth={1.5} />
      </Button>
    </div>
  );
}
