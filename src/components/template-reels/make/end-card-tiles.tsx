"use client";

import type { ReactNode } from "react";
import { END_CARDS, END_CARD_LABEL } from "@/lib/reels/constants";
import type { EndCardKind } from "@/lib/reels/schema";
import { ChoiceTiles } from "./choice-tiles";

// A small drawing of each look (board 3b): the logo as a dot, the line as a bar, the button in the
// brand colour. Not the real end card: the preview shows that.
const logo = <span className="size-2 shrink-0 rounded-full bg-foreground/70" />;
const line = <span className="h-1 w-10 rounded-full bg-foreground/40" />;
const button = <span className="h-2 w-7 rounded-full bg-primary" />;
const SAMPLE: Record<EndCardKind, ReactNode> = {
  none: <span className="text-xs text-background/70">No end card</span>,
  over: <span className="absolute top-2.5 flex items-center gap-1.5 rounded-full bg-background py-1 pr-1 pl-1.5">{logo}{button}</span>,
  card: (
    <span className="absolute inset-0 flex items-center justify-center bg-foreground/40">
      <span className="flex w-16 flex-col items-center gap-1.5 rounded-md bg-background py-2">{logo}{line}{button}</span>
    </span>
  ),
  full: (
    <span
      className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 bg-background"
      style={{ backgroundImage: "radial-gradient(circle at 50% 0%, color-mix(in oklab, var(--yellow-500) 30%, transparent), transparent 65%)" }}
    >
      {logo}{line}{button}
    </span>
  ),
};

const ITEMS = END_CARDS.map((kind) => ({ id: kind, label: END_CARD_LABEL[kind], sample: SAMPLE[kind] }));

/** How a reel ends (D742), one tile each in the board's order; the chosen one has the primary border.
 *  A press chooses: nothing else is asked. */
export function EndCardTiles({ chosen, onPick, disabled = false }: {
  chosen: EndCardKind;
  onPick: (kind: EndCardKind) => void;
  /** Shown as they are, and not to be changed. */
  disabled?: boolean;
}) {
  return <ChoiceTiles items={ITEMS} isOn={(kind) => kind === chosen} onPress={onPick} disabled={disabled} />;
}
