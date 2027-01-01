"use client";

import { useState, type ReactNode } from "react";
import { Check, Copy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import type { ClipSent, ReelClip } from "@/lib/reels/schema";
import { cn } from "@/lib/utils";
import { ClipPromptText } from "./clip-prompt-text";

/** What a clip's video model was sent (D735), laid out to read beside the clip (D736): the clip as
 *  it was made and the pictures in the order sent on one side, the prompt word for word in large
 *  type on the other, with a toggle to lay the same words out shot by shot. All of it as kept with the clip when it was made, never rebuilt from the board, so it
 *  still reads right after the board has changed. */
export function ClipPromptBody({ clip }: { clip: ReelClip & { sent: ClipSent } }) {
  const { sent } = clip;
  const [copied, setCopied] = useState(false);
  // Word for word as sent unless asked: laid out is the same words, cut into a block for each shot.
  const [laidOut, setLaidOut] = useState(false);

  // "Copied" only when the copy really happened (as in shared/copy-row.tsx); if the browser
  // refuses, the prompt is still there to select by hand.
  async function copy() {
    try {
      await navigator.clipboard.writeText(sent.prompt);
    } catch {
      return;
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  const side = clip.videoUrl !== null || sent.pictures.length > 0;
  return (
    <div className={cn("grid min-w-0 items-start gap-x-10 gap-y-8", side && "lg:grid-cols-[18.75rem_minmax(0,1fr)]")}>
      {side && (
        <div className="flex max-w-[18.75rem] flex-col gap-6 lg:sticky lg:top-0">
          {/* The clip the prompt made, before captions and the rest were added. */}
          {clip.videoUrl && (
            <video src={clip.videoUrl} controls playsInline preload="metadata" aria-label="The clip as it was made"
              className={cn("w-full rounded-xl bg-foreground/90 object-contain", clip.shape === "16:9" ? "aspect-video" : "aspect-[9/16]")} />
          )}
          {sent.pictures.length > 0 && (
            <div className="flex flex-col gap-2.5">
              <div className="flex flex-col">
                <h3 className="font-sans text-sm font-semibold text-foreground">Pictures sent, in this order</h3>
                <span className="text-sm text-muted-foreground">Click one to open the file.</span>
              </div>
              <ul className="grid grid-cols-3 gap-x-2.5 gap-y-3">
                {sent.pictures.map((url, i) => {
                  const isAvatar = i === sent.avatarAt;
                  return (
                    <li key={`${i}-${url}`} className="flex flex-col items-center gap-1">
                      {/* The whole picture, never cropped. A browser turns a photo by its own orientation tag,
                          and a video model may not: a photo that looks upright here can still reach the model
                          turned. The link opens the file itself, to check. */}
                      <a href={url} target="_blank" rel="noreferrer" className="block aspect-square w-full overflow-hidden rounded-lg border bg-muted">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={url} alt={isAvatar ? `Image ${i + 1}, the avatar` : `Image ${i + 1}`} loading="lazy" className="size-full object-contain" />
                      </a>
                      <span className="text-center text-sm font-medium text-foreground tabular-nums">{isAvatar ? `Image ${i + 1} · avatar` : `Image ${i + 1}`}</span>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </div>
      )}
      <section aria-label="The exact prompt sent" className="flex min-w-0 flex-col gap-5 text-lg leading-relaxed text-foreground">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="font-display text-xl font-semibold">The exact prompt sent</h3>
          <div className="flex flex-wrap items-center gap-2">
            <ToggleGroup aria-label="How the prompt is shown" variant="outline" size="sm" spacing={0}
              value={[laidOut ? "laid-out" : "as-sent"]} onValueChange={(v: string[]) => v[0] && setLaidOut(v[0] === "laid-out")}>
              <ToggleGroupItem value="as-sent">As sent</ToggleGroupItem>
              <ToggleGroupItem value="laid-out">Laid out</ToggleGroupItem>
            </ToggleGroup>
            <Button type="button" variant="outline" size="sm" onClick={() => void copy()}>
              {copied ? <Check className="text-primary" strokeWidth={1.5} aria-hidden /> : <Copy strokeWidth={1.5} aria-hidden />}
              {copied ? "Copied" : "Copy"}
            </Button>
          </div>
        </div>
        {/* Word for word as sent: nothing is relabelled or rearranged. Each line of the prompt (its
            opening lines, then one per shot) is a paragraph, only so a long shot line is easy to find. */}
        {laidOut ? <ClipPromptText prompt={sent.prompt} /> : (
          <div className="flex flex-col gap-5">
            {sent.prompt.split("\n").map((line, i) => <p key={i} className="break-words whitespace-pre-wrap">{line}</p>)}
          </div>
        )}
      </section>
    </div>
  );
}

/** What a clip was sent, in a wide drawer from the right (board 3c). Nothing for a clip with nothing
 *  kept, or one still being made. Its parent holds whether it is open. */
export function ClipPromptSheet({ clip, modelLabel, open, onOpenChange }: {
  clip: ReelClip;
  /** The video model's name, as the model choice shows it. */
  modelLabel: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { sent } = clip;
  if (!sent || clip.status === "making") return null;
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="gap-0 data-[side=right]:w-[min(70rem,94vw)] data-[side=right]:sm:max-w-none">
        <SheetHeader className="gap-1 px-8 pt-7 pb-6">
          <SheetTitle className="font-display text-2xl font-semibold">{clip.status === "ready" ? `Prompt · version ${clip.version}` : "Prompt · the clip that failed"}</SheetTitle>
          <SheetDescription className="tabular-nums">What the video model was sent to make this clip. {modelLabel} · {clip.shape} · {clip.seconds} s</SheetDescription>
        </SheetHeader>
        <div className="min-h-0 flex-1 overflow-y-auto px-8 pb-10">
          <ClipPromptBody clip={{ ...clip, sent }} />
        </div>
      </SheetContent>
    </Sheet>
  );
}

/** A link that opens what a clip was sent, for where there are no three dots (a clip that failed). */
export function ClipPromptButton({ clip, modelLabel, children, className }: {
  clip: ReelClip;
  modelLabel: string;
  /** The button's words. */
  children: ReactNode;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  if (!clip.sent || clip.status === "making") return null;
  return (
    <>
      <Button variant="link" size="sm" className={className} onClick={() => setOpen(true)}>{children}</Button>
      <ClipPromptSheet clip={clip} modelLabel={modelLabel} open={open} onOpenChange={setOpen} />
    </>
  );
}
