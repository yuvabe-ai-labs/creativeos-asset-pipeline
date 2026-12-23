"use client";

import { useRef } from "react";
import { Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { TemplateConcept } from "@/lib/templates/schema";
import { cn } from "@/lib/utils";

/** One concept to pick (board 2a): its example clip, playing muted while pointed at or focused,
 *  its name and its idea. The clip loads only when it is first played. */
export function ConceptCard({ concept, picked, onPick }: { concept: TemplateConcept; picked: boolean; onPick: () => void }) {
  const clip = useRef<HTMLVideoElement>(null);
  const play = () => void clip.current?.play().catch(() => {});
  const stop = () => {
    const video = clip.current;
    if (!video) return;
    video.pause();
    video.currentTime = 0;
  };

  return (
    <Button
      variant="ghost"
      aria-pressed={picked}
      onClick={onPick}
      onMouseEnter={play}
      onMouseLeave={stop}
      onFocus={play}
      onBlur={stop}
      className={cn(
        "h-auto w-full flex-col items-stretch gap-2 rounded-xl border bg-card p-2 text-left whitespace-normal shadow-card",
        picked && "border-primary ring-1 ring-primary",
      )}
    >
      <span className="relative flex aspect-[9/16] w-full items-center justify-center overflow-hidden rounded-lg bg-foreground text-background">
        {concept.clipUrl ? (
          <video ref={clip} src={concept.clipUrl} muted loop playsInline preload="none" className="absolute inset-0 size-full object-cover" />
        ) : (
          <span className="px-2 text-center text-xs font-normal">No clip yet</span>
        )}
        {picked && (
          <span className="absolute top-1.5 right-1.5 flex size-5 items-center justify-center rounded-full bg-primary text-primary-foreground">
            <Check className="size-3" strokeWidth={3} aria-hidden />
          </span>
        )}
      </span>
      <span className="flex flex-col gap-0.5 px-0.5 pb-0.5">
        <span className="text-sm font-semibold">{concept.name}</span>
        <span className="line-clamp-3 text-xs font-normal text-muted-foreground">{concept.idea}</span>
      </span>
    </Button>
  );
}
