"use client";

import { useRef, useState } from "react";
import { Upload } from "lucide-react";
import { TEMPLATE_CLIP_EXTENSIONS, TEMPLATE_CLIP_MAX_LABEL } from "@/lib/templates/constants";
import type { ConceptSource } from "@/lib/templates/schema";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { ConceptPinInput } from "./concept-pin-input";
import { ConceptSourceNote } from "./concept-source-note";

const ACCEPT = TEMPLATE_CLIP_EXTENSIONS.map((e) => `.${e}`).join(",");

/** A concept's one video: a drop zone and a pin link box until there is one, then the video, where
 *  it is from, and Replace video. */
export function ConceptVideoPanel({ clipUrl, source = null, busy, onFile, onLink, onByHand }: {
  clipUrl: string | null;
  source?: ConceptSource | null;
  busy: boolean;
  onFile: (file: File) => void;
  onLink: (url: string) => void;
  /** Shown under the pin box while there is no video: carry on without one. */
  onByHand?: () => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const pick = () => input.current?.click();
  const picker = (
    <Input
      ref={input} type="file" accept={ACCEPT} className="hidden" aria-hidden tabIndex={-1}
      onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ""; if (file) onFile(file); }}
    />
  );

  if (clipUrl) {
    return (
      <div className="flex flex-col gap-3">
        <video src={clipUrl} controls muted playsInline preload="metadata" aria-label="The concept's example clip" className="aspect-[9/16] w-full rounded-lg bg-foreground/90 object-contain" />
        {source && <ConceptSourceNote source={source} />}
        <Button type="button" variant="outline" size="sm" disabled={busy} onClick={pick}>Replace video</Button>
        <p className="text-xs text-muted-foreground">One video makes one concept. The team sees this clip when they pick a concept; the brand never does.</p>
        {picker}
      </div>
    );
  }
  return (
    <div className="flex flex-col items-center gap-4">
      <div
        onDragOver={(e) => { e.preventDefault(); setOver(true); }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); const file = e.dataTransfer.files?.[0]; if (file && !busy) onFile(file); }}
        className={cn(
          "flex w-full flex-col items-center gap-2.5 rounded-xl border-[1.5px] border-dashed border-primary/45 bg-primary/[0.03] px-6 py-11 text-center transition-colors duration-200",
          over && "bg-primary/10",
        )}
      >
        <Upload className="size-9 text-primary" strokeWidth={1.5} aria-hidden />
        <span className="font-display text-xl font-semibold">Add one video that shows the format</span>
        <span className="text-muted-foreground">Drop it here. Up to {TEMPLATE_CLIP_MAX_LABEL}: mp4, mov or webm.</span>
        <Button type="button" className="mt-2" disabled={busy} onClick={pick}>Choose a video</Button>
        {picker}
      </div>
      <ConceptPinInput busy={busy} onLink={onLink} />
      {onByHand && <Button type="button" variant="link" className="font-semibold text-foreground" onClick={onByHand}>Fill it in by hand</Button>}
    </div>
  );
}
