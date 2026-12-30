"use client";

import { Loader2 } from "lucide-react";
import { GatedButton } from "@/components/permissions/gated-button";
import { Button } from "@/components/ui/button";
import { FINISH_NO_VOICE, FINISH_WIDE, TAKE_OUT_LABEL } from "@/lib/reels/constants";
import { FinishLines } from "./finish-lines";
import type { ClipView } from "./use-clip-view";

const note = "text-center text-[0.8125rem] text-muted-foreground";

/** Under a clip's video, what has been done to finish it (D730): the lines while it is finished, the way
 *  to the clip as it was made once it is, and Try again when it could not be. A finished reel also says
 *  what the check found (D732): the caption words that are not in the script, with one press to take
 *  them out, and what is only noted. Only the newest clip is ever finished again: an older version
 *  says nothing while working or failed, and offers no press. */
export function ClipFinishNote({ view, asMade, onAsMade, mayGenerate, retrying, retryError, onRetry, onTakeOut }: {
  view: ClipView;
  /** The clip as made is playing, not the finished reel. */
  asMade: boolean;
  onAsMade: (asMade: boolean) => void;
  mayGenerate: boolean;
  /** A press here (Try again, or taking words out) is starting. */
  retrying: boolean;
  /** Why the press did not start, said where the button is. */
  retryError: string | null;
  onRetry: () => void;
  /** Takes the words that are not in the script out of the captions. */
  onTakeOut: () => void;
}) {
  const { shown, finish, isNewest } = view;
  if (!shown) return null;
  if (!finish) return shown.shape === "16:9" ? <p className={note}>{FINISH_WIDE}</p> : null;
  if (finish.status === "done") {
    const notes = finish.notes.map((n) => <p key={n.key} className={note}>{n.text}</p>);
    // No file with something said: every caption word was taken out.
    if (finish.noVoice || !finish.url) return notes.length > 0 ? <div className="flex flex-col gap-1">{notes}</div> : <p className={note}>{FINISH_NO_VOICE}</p>;
    return (
      <div className="flex flex-col gap-2">
        <Button variant="link" size="sm" className="self-center" onClick={() => onAsMade(!asMade)}>
          {asMade ? "Watch the finished reel" : "Watch the clip as it was made"}
        </Button>
        {finish.faults.map((f) => <p key={f.key} className="text-[0.8125rem] text-foreground">{f.text}</p>)}
        {isNewest && finish.faults.length > 0 && (
          <>
            {retryError && <p role="alert" className="text-sm font-medium text-destructive-text">{retryError}</p>}
            <GatedButton allowed={mayGenerate} variant="outline" size="sm" className="w-full" disabled={retrying} onClick={onTakeOut}>
              {retrying && <Loader2 className="animate-spin" strokeWidth={1.5} aria-hidden />}
              {TAKE_OUT_LABEL}
            </GatedButton>
          </>
        )}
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
