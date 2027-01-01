"use client";

import type { CaptionStyle, TransitionKind } from "@/lib/reels/schema";
import { CaptionStyleTiles } from "./caption-style-tiles";
import { ChoiceGroup } from "./choice-group";
import { TransitionTiles } from "./transition-tiles";

/** What the finished reel is made with, under the newest clip's choices (D734, D739, board 3b): its
 *  caption style, then the transitions it may use. A tile pressed is remembered on the reel at once;
 *  the finished reel changes only on Finish again, which is under the clip. */
export function FinishSettings({ chosen, onPick, transitions, onToggleTransition, disabled, error }: {
  chosen: CaptionStyle;
  onPick: (style: CaptionStyle) => void;
  /** The transition tiles that are on. */
  transitions: readonly TransitionKind[];
  onToggleTransition: (kind: TransitionKind) => void;
  disabled: boolean;
  /** Why the tile pressed was not saved, or its preview not read. */
  error: string | null;
}) {
  return (
    <>
      <ChoiceGroup title="Caption style">
        <CaptionStyleTiles chosen={chosen} onPick={onPick} disabled={disabled} />
        {error && <p role="alert" className="text-sm font-medium text-destructive-text">{error}</p>}
      </ChoiceGroup>
      <ChoiceGroup title="Transition">
        <p className="text-[0.8125rem] text-muted-foreground">The ones the app may use. It decides where each one goes, from the script.</p>
        <TransitionTiles on={transitions} onToggle={onToggleTransition} disabled={disabled} />
      </ChoiceGroup>
    </>
  );
}
