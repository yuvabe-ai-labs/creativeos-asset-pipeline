"use client";

import { Loader2 } from "lucide-react";
import { GatedButton } from "@/components/permissions/gated-button";
import { FINISH_NO_VOICE, FINISH_OWES_TRANSITIONS, FINISH_STYLE_NONE, FINISH_WIDE } from "@/lib/reels/constants";
import type { FinishNote } from "@/lib/reels/schema";
import { FinishLines } from "./finish-lines";
import type { ClipView } from "./use-clip-view";

const note = "text-center text-[0.8125rem] text-muted-foreground";

/** The finish's notes with the line about its transitions put in place of the kept one (or after them). */
function withLine(notes: FinishNote[], line: string | null): FinishNote[] {
  const mine = line === null ? [] : [{ key: "transitions" as const, text: line }];
  if (!notes.some((n) => n.key === "transitions")) return [...notes, ...mine];
  return notes.flatMap((n) => (n.key === "transitions" ? mine : [n]));
}

/** Under a clip's video, what has been done to finish it (D730): the lines while it is finished, the way
 *  and Try again when it could not be (the way to the clip as it was made is in the clip's three dots, D736). A finished reel also says
 *  what the check did (D732): the caption words it left out because the script does not have them,
 *  and what it only notes. Nothing is asked. After another caption style is chosen (D734) it says the
 *  finished reel still has the last look, with Finish again; while other tiles are tried, the line about its
 *  transitions is the one for them (D739). A finished reel whose transitions were never chosen says so, with
 *  Finish again, though nothing was changed (D740). Only the newest clip is ever finished again: an older
 *  version says nothing while working or failed, and offers no press. */
export function ClipFinishNote({ view, mayGenerate, retrying, retryError, onRetry, onAgain, againHeld = false, transitionsLine }: {
  view: ClipView;
  mayGenerate: boolean;
  /** Try again is starting. */
  retrying: boolean;
  /** Why the press did not start, said where the button is. */
  retryError: string | null;
  onRetry: () => void;
  /** Finish again, where the reel's settings can be changed (the board). */
  onAgain?: () => void;
  /** A tile pressed, or an end card word typed, is still being saved: Finish again waits for it. */
  againHeld?: boolean;
  /** While other settings are tried: which cut gets which transition with them, said in place of the
   *  kept line (null: nothing to say). Left out, the kept line is said. */
  transitionsLine?: string | null;
}) {
  const { shown, finish, isNewest } = view;
  if (!shown) return null;
  if (!finish) return shown.shape === "16:9" ? <p className={note}>{FINISH_WIDE}</p> : null;
  if (finish.status === "done") {
    const kept = transitionsLine === undefined ? finish.notes : withLine(finish.notes, transitionsLine);
    const notes = kept.map((n) => <p key={n.key} className={note}>{n.text}</p>);
    const changed = onAgain !== undefined && view.captions.offered && view.captions.changed;
    // Nothing changed, but the reel's transitions were never chosen (D740): the same button, with its own line.
    const owed = onAgain !== undefined && view.captions.offered && view.captions.owed;
    const again = (changed || owed) && (
      <div className="flex flex-col gap-2">
        <p className="text-[0.8125rem] text-foreground">{changed ? "You changed the settings. The finished reel still has the last look." : FINISH_OWES_TRANSITIONS}</p>
        {/* Why the press did not start, or that the last Finish again could not be made. */}
        {(retryError ?? finish.error) && <p role="alert" className="text-sm font-medium text-destructive-text">{retryError ?? finish.error}</p>}
        <GatedButton allowed={mayGenerate} className="w-full" triggerClassName="block" disabled={retrying || againHeld} onClick={onAgain}>
          {retrying && <Loader2 className="animate-spin" strokeWidth={1.5} aria-hidden />}
          Finish again
        </GatedButton>
      </div>
    );
    // No file: captions were off, the clip has no voice, or every caption word was left out (then the notes say so).
    if (finish.noVoice || !finish.url) {
      const said = finish.madeWith?.captionStyle === "none" ? FINISH_STYLE_NONE : finish.notes.length === 0 ? FINISH_NO_VOICE : null;
      return (
        <div className="flex flex-col gap-2">
          {again}
          {said && <p className={note}>{said}</p>}
          {notes}
        </div>
      );
    }
    if (!again && finish.faults.length === 0 && notes.length === 0) return null;
    return (
      <div className="flex flex-col gap-2">
        {again}
        {/* Only a reel finished before the words were left out by themselves still has these. */}
        {finish.faults.map((f) => <p key={f.key} className={note}>{f.text}</p>)}
        {notes}
      </div>
    );
  }
  if (!isNewest) return null;
  if (finish.status === "working") return <div className="self-center"><FinishLines finish={finish} /></div>;
  return (
    <div className="flex flex-col gap-2">
      <p role="alert" className="text-sm font-medium text-destructive-text">{retryError ?? finish.error}</p>
      <GatedButton allowed={mayGenerate} variant="outline" size="sm" className="w-full" disabled={retrying} onClick={onRetry}>
        {retrying && <Loader2 className="animate-spin" strokeWidth={1.5} aria-hidden />}
        Try again
      </GatedButton>
    </div>
  );
}
