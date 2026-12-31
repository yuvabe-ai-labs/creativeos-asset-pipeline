"use client";

import { Loader2 } from "lucide-react";
import { GatedButton } from "@/components/permissions/gated-button";
import { Button } from "@/components/ui/button";
import { FINISH_NO_VOICE, FINISH_STYLE_NONE, FINISH_WIDE } from "@/lib/reels/constants";
import { FinishLines } from "./finish-lines";
import type { ClipView } from "./use-clip-view";

const note = "text-center text-[0.8125rem] text-muted-foreground";

/** Under a clip's video, what has been done to finish it (D730): the lines while it is finished, the way
 *  to the clip as it was made once it is, and Try again when it could not be. A finished reel also says
 *  what the check did (D732): the caption words it left out because the script does not have them,
 *  and what it only notes. Nothing is asked. After another caption style is chosen (D734) it says the
 *  finished reel still has the last look, with Finish again. Only the newest clip is ever finished again: an older
 *  version says nothing while working or failed, and offers no press. */
export function ClipFinishNote({ view, asMade, onAsMade, mayGenerate, retrying, retryError, onRetry, onAgain, againHeld = false }: {
  view: ClipView;
  /** The clip as made is playing, not the finished reel. */
  asMade: boolean;
  onAsMade: (asMade: boolean) => void;
  mayGenerate: boolean;
  /** Try again is starting. */
  retrying: boolean;
  /** Why the press did not start, said where the button is. */
  retryError: string | null;
  onRetry: () => void;
  /** Finish again, where the reel's settings can be changed (the board). */
  onAgain?: () => void;
  /** The style pressed is still being saved: Finish again waits for it. */
  againHeld?: boolean;
}) {
  const { shown, finish, isNewest } = view;
  if (!shown) return null;
  if (!finish) return shown.shape === "16:9" ? <p className={note}>{FINISH_WIDE}</p> : null;
  if (finish.status === "done") {
    const notes = finish.notes.map((n) => <p key={n.key} className={note}>{n.text}</p>);
    const changed = onAgain !== undefined && view.captions.offered && view.captions.changed;
    const again = changed && (
      <div className="flex flex-col gap-2">
        <p className="text-[0.8125rem] text-foreground">You changed the settings. The finished reel still has the last look.</p>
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
      const said = finish.madeWith?.captionStyle === "none" ? FINISH_STYLE_NONE : notes.length === 0 ? FINISH_NO_VOICE : null;
      return (
        <div className="flex flex-col gap-2">
          {again}
          {said && <p className={note}>{said}</p>}
          {notes}
        </div>
      );
    }
    return (
      <div className="flex flex-col gap-2">
        {again}
        <Button variant="link" size="sm" className="self-center" onClick={() => onAsMade(!asMade)}>
          {!asMade ? "Watch the clip as it was made" : changed ? "Watch the preview" : "Watch the finished reel"}
        </Button>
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
