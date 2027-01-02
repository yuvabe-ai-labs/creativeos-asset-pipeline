"use client";

import type { ReactNode } from "react";
import { CLIP_STATE_LABEL } from "@/lib/reels/constants";
import type { ClipShape } from "@/lib/reels/schema";
import { cn } from "@/lib/utils";
import type { ClipView } from "./use-clip-view";

/** A reel's clip on screen: the video, a dark frame while it is made, a dashed one when there is
 *  none yet. It holds no state: its parent keeps the version viewed, and shows the versions and the
 *  three dots beside the clip's title (clip-card-tools.tsx). */
export function ClipPlayer({ view, emptyShape = "9:16", asMade = false, preview = null, under, making, className }: {
  view: ClipView;
  /** The frame's shape while the reel has no clip. */
  emptyShape?: ClipShape;
  /** Plays the clip as it was made, not the finished reel. */
  asMade?: boolean;
  /** Shown in place of the video: the clip with its captions in a style not yet made (D734). */
  preview?: ReactNode;
  /** What is said about the clip's finish, straight under the video. */
  under?: ReactNode;
  /** What is being done while the clip is made (D744), straight under the frame. */
  making?: ReactNode;
  className?: string;
}) {
  const { state, shown, newest } = view;
  // The clip on screen: the one being made, else the ready one viewed, else the failed one.
  const onScreen = state === "making" ? newest : shown ?? newest;
  const wide = (onScreen?.shape ?? emptyShape) === "16:9";
  const video = state !== "making" ? shown : null;
  const src = video ? view.playUrl(asMade) : null;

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
      {state === "making" && making}
    </div>
  );
}
