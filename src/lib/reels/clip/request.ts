import type { OnScreen } from "@/lib/templates/schema";
import type { ClipAvatar, Reel } from "../schema";
import type { ClipModelId } from "./models";

// The checks before Make it, and the pictures a clip is sent. Pure: the browser and the server run the same ones.

export const CLIP_REFUSALS = {
  notReady: "Finish the board first.",
  noAvatar: "Choose an avatar first.",
  noPicture: "Keep at least one product picture ticked.",
  tooLong: (label: string, max: number) => `${label} makes up to ${max} s. Shorten the shots.`,
  tooShort: (label: string, min: number) => `${label} needs at least ${min} s. Lengthen the shots.`,
} as const;

/** The clip's length: the shots' own seconds, added. */
export function clipSeconds(shots: readonly { text: { seconds: number } }[]): number {
  return shots.reduce((sum, s) => sum + s.text.seconds, 0);
}

/** Only a person on screen has an avatar part (D706): hands and none have none. */
export function needsAvatar(onScreen: OnScreen): boolean {
  return onScreen === "person";
}

/** The first reason Make it is off, or null. `limits` come from the model's catalog row
 *  (its duration param's min and max), `label` is the model's name. */
export function clipRefusal(args: {
  reel: Pick<Reel, "status" | "onScreen" | "shots">; modelId: ClipModelId; label: string;
  limits: { min: number; max: number }; avatar: ClipAvatar | null; pictureCount: number; skipped: readonly string[];
}): string | null {
  const { reel, label, limits, avatar, pictureCount, skipped } = args;
  if (reel.status !== "ready") return CLIP_REFUSALS.notReady;
  if (needsAvatar(reel.onScreen) && !avatar) return CLIP_REFUSALS.noAvatar;
  if (pictureCount - skipped.length < 1) return CLIP_REFUSALS.noPicture;
  const seconds = clipSeconds(reel.shots);
  if (seconds > limits.max) return CLIP_REFUSALS.tooLong(label, limits.max);
  if (seconds < limits.min) return CLIP_REFUSALS.tooShort(label, limits.min);
  return null;
}

/** The pictures sent, in order: the storyboard sheet first (when the reel has one), then the product's
 *  pictures minus `skipped` (the ones unticked, on every model), then the avatar's picture last. */
export function clipReferences(args: {
  modelId: ClipModelId; pictures: readonly string[]; skipped: readonly string[]; avatar: ClipAvatar | null;
  sheet?: string | null;
}): { urls: string[]; avatarIndex: number | null; sheetIndex: 0 | null } {
  const dropped = new Set(args.skipped);
  const urls = args.pictures.filter((u) => !dropped.has(u));
  const sheetIndex = args.sheet ? 0 : null;
  if (args.sheet) urls.unshift(args.sheet);
  if (!args.avatar) return { urls, avatarIndex: null, sheetIndex };
  urls.push(args.avatar.url);
  return { urls, avatarIndex: urls.length - 1, sheetIndex };
}
