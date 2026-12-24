import { latestClip } from "@/lib/reels/rules";
import type { Reel, ReelClip } from "@/lib/reels/schema";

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
};

/** `viewedId` is the version stepped to, or null to follow the newest. */
export function clipView(reel: Pick<Reel, "clips">, viewedId: string | null): ClipView {
  const ready = reel.clips.filter((c) => c.status === "ready");
  const newest = latestClip(reel.clips);
  const shown = (viewedId ? ready.find((c) => c.id === viewedId) : undefined) ?? ready[ready.length - 1] ?? null;
  const at = shown ? ready.indexOf(shown) : -1;
  return {
    ready, shown, newest,
    state: newest?.status ?? "ready",
    canStep: { earlier: at > 0, later: at !== -1 && at < ready.length - 1 },
  };
}
