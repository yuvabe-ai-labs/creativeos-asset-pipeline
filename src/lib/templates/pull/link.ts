// The links a concept's video may come from: a Pinterest pin or an Instagram reel or post (D741).
// Every place that takes, keeps or shows such a link asks here, so they cannot disagree. Pure.

import { parseInstagramUrl } from "./instagram";
import { parsePinUrl } from "./pin";

/** Where a pulled video comes from. An upload is only measured. */
export type PullFrom = "pin" | "reel" | "upload";

export type ConceptLink = { from: "pin" | "reel"; url: URL };

/** The link and its kind when the text is a pin link or an Instagram reel or post link, else null. */
export function parseConceptLink(input: string): ConceptLink | null {
  const pin = parsePinUrl(input);
  if (pin) return { from: "pin", url: pin };
  const reel = parseInstagramUrl(input);
  return reel ? { from: "reel", url: reel } : null;
}
