"use client";

import type { CaptionStyle, EndCardKind, TransitionKind } from "@/lib/reels/schema";
import { CaptionStyleTiles } from "./caption-style-tiles";
import { ChoiceGroup } from "./choice-group";
import { EndCardLogo } from "./end-card-logo";
import { EndCardTiles } from "./end-card-tiles";
import { EndCardWords } from "./end-card-words";
import { TransitionTiles } from "./transition-tiles";
import type { CaptionView } from "./use-clip-view";
import type { EndCardState } from "./use-end-card";

/** What the finished reel is made with, under the newest clip's choices (D734, D739, D742, board 3b): its
 *  caption style, the transitions it may use, then how it ends, with the end card's words. A tile pressed is remembered on the reel at once;
 *  the finished reel changes only on Finish again, which is under the clip. */
export function FinishSettings({ chosen, onPick, transitions, onToggleTransition, endCard, onEndCard, logo, endMark, brand, end, disabled, error }: {
  chosen: CaptionStyle;
  onPick: (style: CaptionStyle) => void;
  /** The transition tiles that are on. */
  transitions: readonly TransitionKind[];
  onToggleTransition: (kind: TransitionKind) => void;
  /** How the reel ends; what its end card waits for and was made with; the brand's name; its words and presses. */
  endCard: EndCardKind;
  onEndCard: (kind: EndCardKind) => void;
  logo: CaptionView["logo"];
  endMark: CaptionView["endMark"];
  brand: string;
  end: EndCardState;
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
      <ChoiceGroup title="End card">
        <EndCardTiles chosen={endCard} onPick={onEndCard} disabled={disabled} />
        {endCard !== "none" && (
          <>
            <EndCardWords words={end.words} kept={end.kept} onType={end.type} disabled={disabled} error={end.wordsError} />
            <EndCardLogo logo={logo} mark={endMark} brand={brand} end={end} disabled={disabled} />
          </>
        )}
      </ChoiceGroup>
    </>
  );
}
