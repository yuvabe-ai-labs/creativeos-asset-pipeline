"use client";

import type { Ref } from "react";

/** A stretch of the message drawn as a badge, end exclusive. */
export type ComposerBadgeSpan = { start: number; end: number };

/** The message box's text drawn again under the textarea, with some stretches as badges (D645: a
 *  node referenced with @). The textarea above it keeps the caret and the editing and shows its own
 *  text transparent, so what the person sees is this copy. It must wrap exactly as the textarea does:
 *  the same padding, size and wrapping, and nothing on a badge that changes its width. */
export function ComposerBadges({ text, spans, mirrorRef }: { text: string; spans: ComposerBadgeSpan[]; mirrorRef: Ref<HTMLDivElement> }) {
  const parts: React.ReactNode[] = [];
  let at = 0;
  for (const s of spans) {
    if (s.start > at) parts.push(text.slice(at, s.start));
    parts.push(
      <span key={s.start} className="rounded-sm bg-primary/10 text-primary ring-2 ring-primary/10 box-decoration-clone">
        {text.slice(s.start, s.end)}
      </span>,
    );
    at = s.end;
  }
  if (at < text.length) parts.push(text.slice(at));
  return (
    <div
      ref={mirrorRef}
      aria-hidden
      className="pointer-events-none absolute inset-0 overflow-hidden px-2.5 py-2 text-base wrap-break-word whitespace-pre-wrap text-foreground md:text-sm"
    >
      {parts}
      {/* A trailing newline in a textarea opens a line; the copy needs a character to do the same. */}
      {"​"}
    </div>
  );
}
