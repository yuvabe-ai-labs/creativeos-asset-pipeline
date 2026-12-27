// How much can be said in a shot (D719). Pure: the script writer's prompt, the check after a script
// is written and the board's highlight all read it, so the three can never disagree.

/** Plain spoken pace. Above this a voice has to rush to fit its shot. */
export const WORDS_PER_SECOND = 2.5;

export function wordCount(line: string): number {
  return line.trim().split(/\s+/).filter(Boolean).length;
}

/** The most words a shot of this length can hold. */
export function wordsThatFit(seconds: number): number {
  return Math.max(0, Math.floor(seconds * WORDS_PER_SECOND));
}

/** A line with more words than its shot can hold. An empty line is never too long. */
export function tooLongToSay(line: string, seconds: number): boolean {
  return seconds > 0 && wordCount(line) > wordsThatFit(seconds);
}

/** What the board says under such a line; null when the line fits. */
export function paceWarning(line: string, seconds: number): string | null {
  if (!tooLongToSay(line, seconds)) return null;
  const fit = wordsThatFit(seconds);
  return `Too long to say in ${seconds} s: ${wordCount(line)} words, about ${fit} ${fit === 1 ? "fits" : "fit"}.`;
}
