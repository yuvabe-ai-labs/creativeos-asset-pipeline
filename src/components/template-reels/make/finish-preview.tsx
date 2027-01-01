"use client";

import { useCallback, useEffect, useRef } from "react";
import type { CaptionStyle, ClipLook, HeardWord } from "@/lib/reels/schema";
import { cn } from "@/lib/utils";

/** `look`: what was found in the clip when it was finished, so the captions sit where the finished
 *  reel has them (D738); null for a clip that was not looked at. */
type Props = { clipUrl: string; words: HeardWord[]; ranked: number[]; style: CaptionStyle; look: ClipLook | null };

/** The finish page, opened as a preview: the same page the worker records. */
const PREVIEW_SRC = "/reel-finish/index.template.html?preview=1";

/** What the framed page is told to draw (public/reel-finish/preview.mjs reads it). */
export function previewMessage({ clipUrl, words, ranked, style, look }: Props) {
  return { type: "reel-finish", clipUrl, words, ranked, style, look };
}

/** A reel's clip with its captions in a style, before the finished reel is made in it (D734). It
 *  frames the finish page itself, so what is seen here is what Finish again makes. The clip's own
 *  controls play and pause it; another style is drawn in place without loading the clip again. */
export function FinishPreview({ clipUrl, words, ranked, style, look, className }: Props & { className?: string }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const loaded = useRef(false);
  const send = useCallback(() => {
    if (!loaded.current) return;
    frame.current?.contentWindow?.postMessage(previewMessage({ clipUrl, words, ranked, style, look }), window.location.origin);
  }, [clipUrl, words, ranked, style, look]);
  // Whenever what is drawn changes, once the page is there.
  useEffect(send, [send]);

  return (
    <iframe ref={frame} src={PREVIEW_SRC} title="Preview of this reel with its captions" allow="autoplay; fullscreen"
      className={cn("aspect-[9/16] w-full rounded-[10px] border-0 bg-foreground/90", className)}
      onLoad={() => { loaded.current = true; send(); }} />
  );
}
