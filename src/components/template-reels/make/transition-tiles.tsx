"use client";

import { TRANSITIONS, TRANSITION_LABEL } from "@/lib/reels/constants";
import type { TransitionKind } from "@/lib/reels/schema";
import { ChoiceTiles } from "./choice-tiles";

// Two shots meeting at a cut, drawn from the board's samples (board 3b) in the theme's colours. Only
// the stops that are the effect itself (the light of a leak) are colours of their own.
const SHOT_A = "color-mix(in oklab, var(--foreground) 90%, var(--background))";
const SHOT_B = "color-mix(in oklab, var(--primary) 25%, var(--foreground))";
const SHOT_C = "color-mix(in oklab, var(--primary) 40%, var(--foreground))";
const SAMPLE: Record<TransitionKind, string> = {
  flash: `linear-gradient(90deg, ${SHOT_A} 0%, ${SHOT_A} 28%, var(--card) 50%, ${SHOT_B} 72%, ${SHOT_B} 100%)`,
  leak: `linear-gradient(90deg, ${SHOT_A} 0%, ${SHOT_A} 25%, #ff7a3c 42%, var(--yellow-500) 52%, ${SHOT_B} 75%, ${SHOT_B} 100%)`,
  zoom: `radial-gradient(circle, ${SHOT_C} 0 16%, ${SHOT_B} 16% 38%, ${SHOT_A} 38%)`,
  whip: `repeating-linear-gradient(180deg, ${SHOT_A} 0 6px, ${SHOT_C} 6px 8px)`,
  dip: `linear-gradient(90deg, ${SHOT_A} 0%, ${SHOT_A} 25%, var(--foreground) 45%, var(--foreground) 55%, ${SHOT_B} 75%, ${SHOT_B} 100%)`,
};
const sample = (kind: TransitionKind) => <span className="absolute inset-0" style={{ background: SAMPLE[kind] }} />;
const ITEMS = TRANSITIONS.map((kind) => ({ id: kind, label: TRANSITION_LABEL[kind], sample: sample(kind) }));

/** The transitions a reel's finish may use (D739), one tile each in the board's order; a tile on has the
 *  primary border. A press turns it on or off: where each one goes is the app's call. */
export function TransitionTiles({ on, onToggle, disabled = false }: {
  on: readonly TransitionKind[];
  onToggle: (kind: TransitionKind) => void;
  /** Shown as they are, and not to be changed. */
  disabled?: boolean;
}) {
  return <ChoiceTiles items={ITEMS} isOn={(kind) => on.includes(kind)} onPress={onToggle} disabled={disabled} />;
}
