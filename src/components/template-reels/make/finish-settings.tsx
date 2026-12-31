"use client";

import type { CaptionStyle } from "@/lib/reels/schema";
import { CaptionStyleTiles } from "./caption-style-tiles";
import { ChoiceGroup } from "./choice-group";

/** What the finished reel is made with, under the newest clip's choices (D734, board 3b): for now its
 *  caption style. A tile pressed is remembered on the reel at once; the finished reel changes only
 *  on Finish again, which is under the clip. */
export function FinishSettings({ chosen, onPick, disabled, error }: {
  chosen: CaptionStyle;
  onPick: (style: CaptionStyle) => void;
  disabled: boolean;
  /** Why the style pressed was not saved, or its preview not read. */
  error: string | null;
}) {
  return (
    <ChoiceGroup title="Caption style">
      <CaptionStyleTiles chosen={chosen} onPick={onPick} disabled={disabled} />
      {error && <p role="alert" className="text-sm font-medium text-destructive-text">{error}</p>}
    </ChoiceGroup>
  );
}
