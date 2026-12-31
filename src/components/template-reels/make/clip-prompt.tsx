"use client";

import { useId, useState, type ReactNode } from "react";
import { Check, Copy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { ClipSent, ReelClip } from "@/lib/reels/schema";

const label = "text-xs text-muted-foreground";

/** What a clip's video model was sent (D735): the model, shape and length, the pictures in the order
 *  sent, and the prompt word for word. All of it as kept with the clip when it was made, never
 *  rebuilt from the board, so it still reads right after the board has changed. */
export function ClipPromptBody({ clip, modelLabel }: { clip: ReelClip & { sent: ClipSent }; modelLabel: string }) {
  const { sent } = clip;
  const id = useId();
  const [copied, setCopied] = useState(false);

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

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <p className="text-sm text-muted-foreground tabular-nums">{modelLabel} · {clip.shape} · {clip.seconds} s</p>
      {sent.pictures.length > 0 && (
        <div className="flex flex-col gap-2">
          <span className={label}>Pictures sent, in this order</span>
          <ul className="flex flex-wrap gap-3">
            {sent.pictures.map((url, i) => {
              const isAvatar = i === sent.avatarAt;
              return (
                <li key={`${i}-${url}`} className="flex flex-col items-center gap-1">
                  {/* The whole picture, never cropped. A browser turns a photo by its own orientation tag,
                      and a video model may not: a photo that looks upright here can still reach the model
                      turned. The link opens the file itself, to check. */}
                  <a href={url} target="_blank" rel="noreferrer" className="block size-20 overflow-hidden rounded-lg border bg-muted">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={url} alt={isAvatar ? `Image ${i + 1}, the avatar` : `Image ${i + 1}`} loading="lazy" className="size-full object-contain" />
                  </a>
                  <span className="text-xs font-semibold text-foreground/80 tabular-nums">{isAvatar ? `Image ${i + 1} · avatar` : `Image ${i + 1}`}</span>
                </li>
              );
            })}
          </ul>
        </div>
      )}
      <div className="flex flex-col gap-2">
        <Label htmlFor={id} className={label}>The exact prompt sent to make this clip</Label>
        <Textarea id={id} readOnly value={sent.prompt} rows={12} className="max-h-64 overflow-y-auto font-sans text-xs" />
        <Button type="button" variant="outline" size="sm" className="self-start" onClick={() => void copy()}>
          {copied ? <Check className="text-primary" strokeWidth={1.5} aria-hidden /> : <Copy strokeWidth={1.5} aria-hidden />}
          {copied ? "Copied" : "Copy"}
        </Button>
      </div>
    </div>
  );
}

/** Opens what a clip was sent. Nothing for a clip with nothing kept, or one still being made. */
export function ClipPromptButton({ clip, modelLabel, children, className }: {
  clip: ReelClip;
  /** The video model's name, as the model choice shows it. */
  modelLabel: string;
  /** The button's words. */
  children: ReactNode;
  className?: string;
}) {
  const { sent } = clip;
  if (!sent || clip.status === "making") return null;
  return (
    <Dialog>
      <DialogTrigger render={<Button variant="link" size="sm" className={className}>{children}</Button>} />
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{clip.status === "ready" ? `Prompt · version ${clip.version}` : "Prompt · the clip that failed"}</DialogTitle>
          <DialogDescription>What the video model was sent to make this clip.</DialogDescription>
        </DialogHeader>
        <ClipPromptBody clip={{ ...clip, sent }} modelLabel={modelLabel} />
      </DialogContent>
    </Dialog>
  );
}
