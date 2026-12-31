"use client";

import type { ReactNode } from "react";
import { ChevronLeft, ChevronRight, ExternalLink } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CLIP_STATE_LABEL } from "@/lib/reels/constants";
import type { ClipShape } from "@/lib/reels/schema";
import { stepVersionId } from "@/lib/versions/viewing";
import { cn } from "@/lib/utils";
import type { ClipView } from "./use-clip-view";

/** A reel's clip on screen, the same on the clips page and on the board: the video with its
 *  versions to step through, a dark frame while it is made, a dashed one when there is none yet.
 *  It holds no state: its parent keeps the version viewed. */
export function ClipPlayer({ view, onView, emptyShape = "9:16", conceptClipUrl = null, asMade = false, preview = null, under, tools, className }: {
  view: ClipView;
  /** Steps to another version. */
  onView: (id: string | null) => void;
  /** The frame's shape while the reel has no clip. */
  emptyShape?: ClipShape;
  /** The concept's own example clip: linked under the reel's clip, to compare the two. */
  conceptClipUrl?: string | null;
  /** Plays the clip as it was made, not the finished reel. */
  asMade?: boolean;
  /** Shown in place of the video: the clip with its captions in a style not yet made (D734). */
  preview?: ReactNode;
  /** What is said about the clip's finish, straight under the video. */
  under?: ReactNode;
  /** What can be opened about the clip on screen (its prompt), under its versions. */
  tools?: ReactNode;
  className?: string;
}) {
  const { state, shown, newest, ready } = view;
  // The clip on screen: the one being made, else the ready one viewed, else the failed one.
  const onScreen = state === "making" ? newest : shown ?? newest;
  const wide = (onScreen?.shape ?? emptyShape) === "16:9";
  const video = state !== "making" ? shown : null;
  const src = video ? view.playUrl(asMade) : null;
  // Versions are stepped newest first.
  const newestFirst = [...ready].reverse();
  const step = (delta: 1 | -1) => onView(stepVersionId(newestFirst, shown?.id ?? null, delta));

  return (
    <div className={cn("flex flex-col justify-center gap-2", className)}>
      <div className={cn("relative self-center overflow-hidden rounded-[10px]", wide ? "aspect-video w-full" : "aspect-[9/16] w-[190px]")}>
        {video && preview ? preview : video && src ? (
          <video key={src} src={src} controls playsInline preload="metadata" aria-label={`Version ${video.version} of this clip`}
            className="size-full bg-foreground/90 object-contain" />
        ) : (
          <div className={cn("flex size-full flex-col justify-between p-2.5",
            state === "making" ? "bg-foreground/80 text-background" : "border border-dashed bg-muted text-muted-foreground")}>
            {onScreen ? <span className="self-end rounded-full bg-foreground/45 px-2 text-xs font-semibold text-background tabular-nums">{onScreen.seconds} s</span> : <span />}
            <span className={cn("self-center text-center text-[0.8125rem]", state === "making" && "text-background/85")}>
              {state === "making" ? CLIP_STATE_LABEL.making : "No clip yet"}
            </span>
            <span />
          </div>
        )}
      </div>
      {video && under}
      {video && ready.length > 1 && (
        <div role="group" aria-label="Versions of this clip" className="flex items-center gap-2 self-center text-xs font-semibold text-foreground/80">
          <Button variant="outline" size="icon-xs" aria-label="Earlier version" disabled={!view.canStep.earlier} onClick={() => step(1)}>
            <ChevronLeft strokeWidth={1.5} />
          </Button>
          <span className="tabular-nums">Version {video.version} of {ready.length}</span>
          <Button variant="outline" size="icon-xs" aria-label="Later version" disabled={!view.canStep.later} onClick={() => step(-1)}>
            <ChevronRight strokeWidth={1.5} />
          </Button>
        </div>
      )}
      {video && tools && <div className="self-center">{tools}</div>}
      {conceptClipUrl && (
        <Button variant="link" size="sm" className="self-center" nativeButton={false} render={<a href={conceptClipUrl} target="_blank" rel="noreferrer" />}>
          Watch the original concept
          <ExternalLink strokeWidth={1.5} aria-hidden />
        </Button>
      )}
    </div>
  );
}
