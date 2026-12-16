"use client";

import { useRef, useState } from "react";
import { Upload } from "lucide-react";
import { TEMPLATE_CLIP_EXTENSIONS, TEMPLATE_CLIP_MAX_LABEL } from "@/lib/templates/constants";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

const ACCEPT = TEMPLATE_CLIP_EXTENSIONS.map((e) => `.${e}`).join(",");

/** A concept's one video: a drop zone until there is one, then the video with Replace video. */
export function ConceptVideoPanel({ clipUrl, busy, onFile }: { clipUrl: string | null; busy: boolean; onFile: (file: File) => void }) {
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
        <span className="text-sm font-semibold">The concept&apos;s example clip</span>
        <video src={clipUrl} controls muted playsInline preload="metadata" className="aspect-[9/16] w-full rounded-lg border bg-muted/50 object-contain" />
        <Button type="button" variant="outline" size="sm" className="self-start" disabled={busy} onClick={pick}>Replace video</Button>
        <p className="text-xs text-muted-foreground">One video makes one concept. The team sees this clip when they pick a concept; the brand never does.</p>
        {picker}
      </div>
    );
  }
  return (
    <div
      onDragOver={(e) => { e.preventDefault(); setOver(true); }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => { e.preventDefault(); setOver(false); const file = e.dataTransfer.files?.[0]; if (file && !busy) onFile(file); }}
      className={cn(
        "flex flex-col items-center gap-2 rounded-xl border border-dashed border-primary/40 px-6 py-12 text-center transition-colors duration-200",
        over && "bg-primary/5",
      )}
    >
      <Upload className="size-6 text-primary" strokeWidth={1.5} aria-hidden />
      <span className="font-semibold">Add one video that shows the format</span>
      <span className="text-sm text-muted-foreground">Drop it here. Up to {TEMPLATE_CLIP_MAX_LABEL}: mp4, mov or webm.</span>
      <Button type="button" className="mt-2" disabled={busy} onClick={pick}>Choose a video</Button>
      {picker}
    </div>
  );
}
