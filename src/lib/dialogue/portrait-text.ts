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

/** How someone feels or acts while speaking: the line's delivery says that, never their voice (D692). */
const MOOD_WORDS = "teasing|embarrassed|calm|assured|confident|playful|cheerful|excited|nervous|anxious|sarcastic|wry|amused|annoyed|irritated|angry|sad|happy|friendly|flirty|flirtatious|joking|joyful|enthusiastic|energetic|bubbly|relaxed|casual|serious|stern|shy|bold|cocky|smug|proud|curious|surprised|impatient|sincere|earnest|mischievous|witty|loud|animated|expressive|upbeat|lively|tired|bored|exasperated|defensive|sheepish|reassuring|authoritative|commanding|persuasive";
const MOOD = new RegExp(`(?:\\b(?:slightly|very|a bit|quite|somewhat|a little|mildly)\\s+)?\\b(?:${MOOD_WORDS})\\b`, "gi");
/** A part about pace or tone ("medium pace", "friendly tone"): the delivery's, too. */
const PACE = /\b(?:pace|paced|tempo|delivery|tone)\b/i;

/**
 * A voice as how someone sounds (gender, age, accent, pitch, timbre), with the words that say a mood
 * or a manner taken out: "male, late 20s, Indian English, loud and teasing" → "male, late 20s, Indian
 * English". Mood in the voice fought the line's own delivery in the video prompt.
 */
export function voiceWithoutMood(voice: string): string {
  const parts = (voice ?? "").split(/(?<=[;,])\s+/).flatMap((raw) => {
    const sep = /[;,]$/.test(raw) ? raw.slice(-1) : "";
    const part = sep ? raw.slice(0, -1) : raw;
    if (PACE.test(part)) return [];
    const left = part.replace(MOOD, " ")
      .replace(/\s+(?:and|or|but|with)\s+(?=(?:and|or|but|with)\b|$)/gi, " ")
      .replace(/^\s*(?:and|or|but|with)\b/i, "")
      .replace(/\b(?:and|or|but|with)\s*$/i, "")
      .replace(/\s+/g, " ").trim();
    return left ? [left + sep] : [];
  });
  return parts.join(" ").replace(/[\s;,.]+$/, "").replace(/^[\s;,]+/, "");
}
