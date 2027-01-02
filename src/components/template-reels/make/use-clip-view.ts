import { latestClip, sameFinishSettings } from "@/lib/reels/rules";
import { DEFAULT_CAPTION_STYLE, DEFAULT_END_CARD, DEFAULT_TRANSITIONS } from "@/lib/reels/constants";
import type { CaptionStyle, ClipFinish, Reel, ReelClip, TransitionKind } from "@/lib/reels/schema";

// What a reel's card on the clips page shows (board 4a). Pure: the card holds no rules.

export type ClipView = {
  /** The ready clips, oldest first. */
  ready: ReelClip[];
  /** The ready clip on screen: the one viewed, else the newest. */
  shown: ReelClip | null;
  /** The reel's last clip: being made, failed, or the newest ready one. */
  newest: ReelClip | null;
  state: "making" | "ready" | "failed";
  canStep: { earlier: boolean; later: boolean };
  /** The shown clip's finish (captions and the rest), or null when it has none. */
  finish: ClipFinish | null;
  /** The shown clip is the newest ready one: only that one can be finished again. */
  isNewest: boolean;
  /** What the video plays: the finished reel once there is one, unless the clip as made is asked for. */
  playUrl: (asMade: boolean) => string | null;
  /** How the reel is finished (its caption style and transition tiles), against how its finished reel was made (D734, D739). */
  captions: CaptionView;
};

export type CaptionView = {
  /** The tiles show: the newest clip, upright, and listened to at least once. */
  offered: boolean;
  /** The reel is being finished: no tile can be pressed. */
  busy: boolean;
  /** The style chosen on the reel. */
  chosen: CaptionStyle;
  /** The transition tiles on for the reel; the four defaults for a reel from before transitions (D739). */
  transitions: TransitionKind[];
  /** The style the finished reel has; null while there is no finished reel to compare with. */
  made: CaptionStyle | null;
  /** Other tiles were chosen since the reel was finished, or another style that would change the reel. */
  changed: boolean;
};

/** A finish has listened once it is done, was made in a style before, or its listening has a result. */
const hasListened = (finish: ClipFinish) =>
  finish.status === "done" || finish.madeWith !== null || finish.steps.some((s) => s.key === "listen" && s.result !== null);

/** `viewedId` is the version stepped to, or null to follow the newest. */
export function clipView(reel: Pick<Reel, "clips"> & Partial<Pick<Reel, "finishSettings">>, viewedId: string | null): ClipView {
  const ready = reel.clips.filter((c) => c.status === "ready");
  const newest = latestClip(reel.clips);
  const shown = (viewedId ? ready.find((c) => c.id === viewedId) : undefined) ?? ready[ready.length - 1] ?? null;
  const at = shown ? ready.indexOf(shown) : -1;
  const finish = shown?.finish ?? null;
  const finished = finish?.status === "done" ? finish.url : null;
  const isNewest = at !== -1 && at === ready.length - 1;
  const chosen = reel.finishSettings?.captionStyle ?? DEFAULT_CAPTION_STYLE;
  // A reel from before transitions has the four defaults on, and was made with them.
  const transitions = reel.finishSettings?.transitions ?? DEFAULT_TRANSITIONS;
  // A reel finished before caption styles was made in the one look there was.
  const made = finish?.status === "done" ? finish.madeWith?.captionStyle ?? DEFAULT_CAPTION_STYLE : null;
  const madeTiles = finish?.madeWith?.transitions ?? DEFAULT_TRANSITIONS;
  // The same tiles in any order are the same (the set rule of sameFinishSettings). The end card is the
  // reel's on both sides here: only the tiles are compared.
  const end = { endCard: reel.finishSettings?.endCard ?? DEFAULT_END_CARD, useName: reel.finishSettings?.useName ?? false };
  const otherTiles = made !== null && !sameFinishSettings({ captionStyle: made, transitions, ...end }, { captionStyle: made, transitions: madeTiles, ...end });
  return {
    ready, shown, newest, finish, isNewest,
    captions: {
      offered: isNewest && shown?.shape !== "16:9" && finish !== null && hasListened(finish),
      busy: finish?.status === "working",
      chosen, transitions, made,
      // A clip with no voice, or with every word left out, has no captions in any style; its tiles can still change.
      changed: otherTiles || (made !== null && chosen !== made && (finish?.url != null || made === "none")),
    },
    playUrl: (asMade) => (asMade ? null : finished) ?? shown?.videoUrl ?? null,
    state: newest?.status ?? "ready",
    canStep: { earlier: at > 0, later: at !== -1 && at < ready.length - 1 },
  };
}

/** One thing the three dots on a clip open. `href` is a link out; the rest are presses. */
export type ClipChoice = { key: "prompt" | "as-made" | "concept"; label: string; href?: string };

/** What the three dots on a reel's clip hold (D736), in order: what the clip on screen was sent, the
 *  way between the finished reel and the clip as it was made, and the concept's own example clip.
 *  Each is there only when it can be opened, so an empty list means no menu. */
export function clipChoices(view: ClipView, asMade: boolean, conceptClipUrl: string | null): ClipChoice[] {
  const { shown, finish, captions } = view;
  const video = view.state !== "making" ? shown : null;
  const choices: ClipChoice[] = [];
  if (video?.sent) choices.push({ key: "prompt", label: "Prompt" });
  // Only a finished reel with a file of its own differs from the clip as made.
  if (video && finish?.status === "done" && !finish.noVoice && finish.url) {
    choices.push({ key: "as-made", label: !asMade ? "Watch the clip as it was made" : captions.offered && captions.changed ? "Watch the preview" : "Watch the finished reel" });
  }
  if (conceptClipUrl) choices.push({ key: "concept", label: "Watch the original concept", href: conceptClipUrl });
  return choices;
}
