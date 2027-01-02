import { endWaits, finishAgainFor, finishOwesTransitions, latestClip, type FinishAgainFor } from "@/lib/reels/rules";
import { DEFAULT_CAPTION_STYLE, DEFAULT_END_CARD, DEFAULT_TRANSITIONS, END_MISSING, FINISH_CHANGED, FINISH_OWES_TRANSITIONS, endHasLogo } from "@/lib/reels/constants";
import type { FinishPreviewData } from "@/lib/reels/finish/preview";
import type { CaptionStyle, ClipFinish, EndCardKind, EndWords, FinishSettings, Reel, ReelClip, TransitionKind } from "@/lib/reels/schema";
import type { EndCard } from "../../../../public/reel-finish/end.mjs";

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
  /** How the reel is finished (its caption style, transition tiles and end card), against how its finished reel was made (D734, D739, D740). */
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
  /** How the reel ends, and whether a person chose the brand's name in place of a logo (D740). */
  endCard: EndCardKind;
  useName: boolean;
  /** "waiting": the reel's end card waits for a logo. "name": it was made with the brand's
   *  name after a skip, and the brand still has no logo. */
  logo: "has" | "waiting" | "name";
  /** The style the finished reel has; null while there is no finished reel to compare with. */
  made: CaptionStyle | null;
  /** A finish made now would give another reel: other tiles, another end card or other words for it since the
   *  reel was finished, or another style that would change the reel (finishAgainFor, by the server's own rule). */
  changed: boolean;
  /** The finished reel's transitions were never chosen, and a tile is on (D740): Finish again chooses them. */
  owed: boolean;
  /** The line over Finish again: why it is offered. Null when it is not. */
  line: string | null;
  /** What the finished end card was made with; null while it is being made, and when it has none. */
  endMark: "logo" | "name" | null;
};

/** A finish has listened once it is done, was made in a style before, or its listening has a result. */
const hasListened = (finish: ClipFinish) =>
  finish.status === "done" || finish.madeWith !== null || finish.steps.some((s) => s.key === "listen" && s.result !== null);

/** What is said over Finish again. A change of the person's comes first, then the end card, then
 *  transitions that were never chosen: one press mends all of them. */
function againLine(why: FinishAgainFor | null, owed: boolean, brand: string): string | null {
  if (why === "settings") return FINISH_CHANGED;
  if (why === "logo") return endHasLogo(brand);
  if (why === "end-card") return END_MISSING;
  return owed ? FINISH_OWES_TRANSITIONS : null;
}

/** What the reel's end card waits for. A reel finished before end cards waits for nothing, whatever its
 *  brand, and neither does one whose brand has a logo by now, skipped or not: that one is offered Finish again.
 *  A skip saved while the finish with it was never made leaves the two ways on, so it can be pressed again. */
function logoOf(finish: ClipFinish | null, endCard: EndCardKind, useName: boolean, hasLogo: boolean): CaptionView["logo"] {
  if (!finish?.end || endCard === "none" || hasLogo) return "has";
  if (finish.end.state === "waiting") return "waiting";
  return useName && finish.end.state === "made" ? "name" : "has";
}

/** `viewedId` is the version stepped to, or null to follow the newest. */
export function clipView(reel: Pick<Reel, "clips"> & Partial<Pick<Reel, "finishSettings" | "endWords" | "brand">>, viewedId: string | null): ClipView {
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
  const endCard = reel.finishSettings?.endCard ?? DEFAULT_END_CARD;
  const useName = reel.finishSettings?.useName ?? false;
  const hasLogo = reel.brand?.hasLogo ?? true;
  const now: FinishSettings = { captionStyle: chosen, transitions, endCard, useName };
  const madeWith: FinishSettings = {
    // A clip with no voice, or with every word left out, has no captions in any style: another style
    // changes nothing in it. Its tiles and its end card still can.
    captionStyle: finish?.url == null && made !== "none" ? chosen : made ?? chosen,
    transitions: finish?.madeWith?.transitions ?? DEFAULT_TRANSITIONS,
    endCard: finish?.madeWith?.endCard ?? DEFAULT_END_CARD, useName: finish?.madeWith?.useName ?? false,
  };
  const why = made === null ? null : finishAgainFor({ settings: madeWith, end: finish?.end ?? null }, { settings: now, words: reel.endWords ?? null, hasLogo });
  const owed = finishOwesTransitions(finish, { transitions });
  return {
    ready, shown, newest, finish, isNewest,
    captions: {
      offered: isNewest && shown?.shape !== "16:9" && finish !== null && hasListened(finish),
      busy: finish?.status === "working",
      chosen, transitions, endCard, useName, logo: logoOf(finish, endCard, useName, hasLogo), made,
      changed: why !== null, owed, line: againLine(why, owed, reel.brand?.name ?? ""),
      endMark: finish?.status === "done" && finish.end?.state === "made" ? finish.end.mark : null,
    },
    playUrl: (asMade) => (asMade ? null : finished) ?? shown?.videoUrl ?? null,
    state: newest?.status ?? "ready",
    canStep: { earlier: at > 0, later: at !== -1 && at < ready.length - 1 },
  };
}

/** The end card the preview page is asked to draw (public/reel-finish/preview.mjs). */
export type EndPreview = Omit<EndCard, "last">;

/** The reel's end card for its preview (D740), with the words as typed; `data` is what the server
 *  says of the brand. Null with None, when a finish made now would wait for the logo, and with neither a line nor a button. */
export function endPreview({ endCard, useName }: Pick<CaptionView, "endCard" | "useName">, words: EndWords, hasLogo: boolean, data: FinishPreviewData["end"]): EndPreview | null {
  if (endCard === "none" || endWaits({ endCard, useName }, hasLogo) || (!words.line.trim() && !words.button.trim())) return null;
  return { kind: endCard, words, mark: hasLogo ? "logo" : "name", brandName: data.brandName, logo: data.logo };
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
