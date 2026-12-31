"use client";

import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { CAPTION_STYLES, CAPTION_STYLE_LABEL } from "@/lib/reels/constants";
import type { CaptionStyle } from "@/lib/reels/schema";
import { cn } from "@/lib/utils";

// A small picture of each look, on the dark of a clip (board 3b). Not the real captions: the preview shows those.
const SAMPLE: Record<CaptionStyle, ReactNode> = {
  none: <span className="text-xs text-background/70">No captions</span>,
  highlight: (
    <span className="whitespace-nowrap text-[0.6875rem] font-semibold uppercase text-background">
      wake up <span className="rounded-sm bg-primary px-1 py-0.5 text-primary-foreground">glowing</span>
    </span>
  ),
  karaoke: (
    <span className="whitespace-nowrap rounded-full bg-foreground px-2.5 py-1 text-[0.6875rem] font-semibold text-background/60">
      <span className="text-background">wake up</span> glowing
    </span>
  ),
  slam: <span className="font-display text-xl font-semibold uppercase tracking-tight text-background">glowing</span>,
  editorial: (
    <span className="whitespace-nowrap text-[0.6875rem] text-background">
      wake up <span className="border-b-2 border-primary/70 font-display text-base font-semibold">glowing</span>
    </span>
  ),
};

/** The caption styles of a reel, one tile each in the board's order; the chosen one has the primary
 *  border. A press chooses: nothing else is asked. */
export function CaptionStyleTiles({ chosen, onPick, disabled = false }: {
  chosen: CaptionStyle;
  onPick: (style: CaptionStyle) => void;
  /** Shown as they are, and not to be changed. */
  disabled?: boolean;
}) {
  return (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(7.5rem,1fr))] gap-3">
      {CAPTION_STYLES.map((style) => {
        const on = style === chosen;
        return (
          <Button
            key={style} variant="outline" aria-pressed={on} disabled={disabled} onClick={() => onPick(style)}
            className={cn("h-auto flex-col items-stretch gap-1.5 rounded-xl border-2 p-2.5 text-left whitespace-normal", on && "border-primary")}
          >
            <span aria-hidden className="flex h-[76px] w-full items-center justify-center overflow-hidden rounded-lg bg-foreground/90 p-2">{SAMPLE[style]}</span>
            <span className="font-semibold">{CAPTION_STYLE_LABEL[style]}</span>
          </Button>
        );
      })}
    </div>
  );
}
