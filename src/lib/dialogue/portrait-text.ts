// D691 — a person's look and voice words, cleaned before any prompt says them. Pure.

/** Words that only say something is not known ("accent and background unspecified"). */
const FILLER = /\b(?:unspecified|unknown|not (?:specified|stated|given|clear|known|mentioned)|n\/a|none given)\b/i;

/** True when a look or voice holds a part that says nothing ("accent unspecified"). */
export function hasFiller(text: string): boolean {
  return FILLER.test(text);
}

/**
 * The words without their filler parts and without a closing full stop, so they sit inside a
 * sentence: "Male, late 20s; accent and background unspecified. Loud." → "Male, late 20s; Loud".
 */
export function cleanPortraitText(text: string): string {
  const parts = (text ?? "").split(/(?<=[;,.])\s+/).filter((p) => p.trim() && !FILLER.test(p));
  return parts.join(" ").trim().replace(/[\s;,.]+$/, "").replace(/;\s*([A-Z])/g, (_, c: string) => `; ${c.toLowerCase()}`);
}
