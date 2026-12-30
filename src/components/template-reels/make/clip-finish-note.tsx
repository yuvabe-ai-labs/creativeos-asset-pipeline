"use client";

import { Loader2 } from "lucide-react";
import { GatedButton } from "@/components/permissions/gated-button";
import { Button } from "@/components/ui/button";
import { FINISH_NO_VOICE, FINISH_WIDE } from "@/lib/reels/constants";
import { FinishLines } from "./finish-lines";
import type { ClipView } from "./use-clip-view";

const note = "text-center text-[0.8125rem] text-muted-foreground";

/** Under a clip's video, what has been done to finish it (D730): the lines while it is finished, the way
 *  to the clip as it was made once it is, and Try again when it could not be. Only the newest clip is
 *  ever finished again: an older version says nothing while working or failed. */
export function ClipFinishNote({ view, asMade, onAsMade, mayGenerate, retrying, retryError, onRetry }: {
  view: ClipView;
  /** The clip as made is playing, not the finished reel. */
  asMade: boolean;
  onAsMade: (asMade: boolean) => void;
  mayGenerate: boolean;
  retrying: boolean;
  /** Why Try again did not start, said where the button is. */
  retryError: string | null;
  onRetry: () => void;
}) {
  const { shown, finish, isNewest } = view;
  if (!shown) return null;
  if (!finish) return shown.shape === "16:9" ? <p className={note}>{FINISH_WIDE}</p> : null;
  if (finish.status === "done") {
    if (finish.noVoice || !finish.url) return <p className={note}>{FINISH_NO_VOICE}</p>;
    return (
      <Button variant="link" size="sm" className="self-center" onClick={() => onAsMade(!asMade)}>
        {asMade ? "Watch the finished reel" : "Watch the clip as it was made"}
      </Button>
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
