"use client";

import { useState } from "react";
import { ImageOff } from "lucide-react";
import { AvatarCreditCost } from "@/components/avatars/avatar-credit-cost";
import { GatedButton } from "@/components/permissions/gated-button";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { PanelImage } from "@/components/visualise/panel-image";
import { NOTE_MAX } from "@/lib/reels/constants";
import type { ReelShot } from "@/lib/reels/schema";

/** What the button under a sketch says: a failed sketch is tried again, a shot never drawn is drawn. */
function drawLabel(status: ReelShot["sketch"]["status"]): string {
  return status === "failed" ? "Try again" : status === "none" ? "Draw" : "Redraw";
}

/** A shot's rough sketch, upright: the picture, a skeleton while it is drawn, or why it failed.
 *  With `onRedraw` it carries the button that draws it again, with its cost, and above it a box
 *  for what should change first: the note is worked into the shot's words, then the shot is drawn.
 *  The box keeps what was written when the note is refused; its row empties it (by key) once a redraw is taken. */
export function ShotSketch({ shot, number, busy, perSketch, mayGenerate, changing = false, takesNote = false, adds = false, onRedraw }: {
  /** Only its sketch is read: a shot not added yet has none. */
  shot: Pick<ReelShot, "sketch">;
  number: number;
  /** The reel is being written or drawn: nothing more can be started on it. */
  busy: boolean;
  perSketch: number | null;
  mayGenerate: boolean;
  /** Its note is being worked into its words. */
  changing?: boolean;
  /** Its script is in, so a note has words to change. */
  takesNote?: boolean;
  /** The frame of a shot not added yet: the note says what the shot is for and is needed, and the
   *  button adds it. The same box and button as a redraw, so the two always look alike. */
  adds?: boolean;
  onRedraw?: (note: string) => void;
}) {
  const [note, setNote] = useState("");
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
            {status === "failed" ? error ?? "This sketch could not be drawn." : adds ? "New shot" : "No sketch yet"}
          </span>
        )}
      </div>
      {onRedraw && takesNote && mayGenerate && !busy && (
        <Textarea
          value={note}
          onChange={(e) => setNote(e.target.value)}
          maxLength={NOTE_MAX}
          rows={2}
          aria-label={adds ? "What is this shot for?" : `What should change in shot ${number}? (optional)`}
          placeholder={adds ? "What is this shot for?" : "What should change? (optional)"}
          className="min-h-0 px-2 py-1.5 text-xs md:text-xs"
        />
      )}
      {onRedraw && (
        <GatedButton
          allowed={mayGenerate} variant="outline" size="xs" disabled={busy || perSketch === null || (adds && note.trim() === "")} triggerClassName="block" className="w-full"
          onClick={() => onRedraw(takesNote ? note.trim() : "")}
        >
          {adds ? (changing ? "Writing the shot…" : "Add shot") : changing ? "Changing the words…" : drawLabel(status)}
          {/* While the note is worked in, the line says only that: with the cost beside it, it is wider than the sketch. */}
          {!changing && perSketch !== null && <span aria-hidden>·</span>}
          {!changing && <AvatarCreditCost credits={perSketch} />}
          {!changing && perSketch !== null && "credits"}
        </GatedButton>
      )}
    </div>
  );
}
