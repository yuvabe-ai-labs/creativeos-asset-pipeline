import type { Shot } from "../schema";

// D687 — what differs between a shot before and after an edit, for the before-and-after card: the
// changed parts are marked, and a change the card has no line for is named.

export type ShownField = "beat" | "lengthSeconds" | "visual" | "vo" | "onScreenText";
export type ShotChanges = { fields: ReadonlySet<ShownField>; others: string[] };

const SHOWN: readonly ShownField[] = ["beat", "lengthSeconds", "visual", "vo", "onScreenText"];
const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/** `before` undefined: a new shot, where everything is new and nothing needs marking. */
export function shotChanges(before: Shot | undefined, after: Shot): ShotChanges {
  if (!before) return { fields: new Set(), others: [] };
  const others = [
    !same(before.onScreen, after.onScreen) && "who is on screen",
    !same(before.voSpeaker, after.voSpeaker) && after.vo.trim() !== "" && "who says the line",
    !same(before.products, after.products) && "products",
    !same(before.location, after.location) && "location",
  ].filter((x): x is string => x !== false);
  return { fields: new Set(SHOWN.filter((f) => before[f] !== after[f])), others };
}
