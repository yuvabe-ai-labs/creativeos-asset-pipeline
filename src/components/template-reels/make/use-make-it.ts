"use client";

import { useState } from "react";
import { toast } from "sonner";
import { useUploadProductPicture } from "@/hooks/queries/products";
import { useClipCredits, useClipModels, useCreateReelAvatar, useMakeClip } from "@/hooks/queries/reels";
import type { Avatar } from "@/lib/avatars/schema";
import { pictureProblem } from "@/lib/products/read/view";
import { CLIP_DEFAULT_MODEL, CLIP_DEFAULT_SHAPE, avatarFits, isClipModel, madeWithSeedream, takesPhoto, type ClipModelId } from "@/lib/reels/clip/models";
import { clipReferences, clipRefusal, clipSeconds, needsAvatar } from "@/lib/reels/clip/request";
import { latestClip } from "@/lib/reels/rules";
import type { ClipAvatar, ClipShape, MakeClipBody, Reel } from "@/lib/reels/schema";
import { refusalMessage } from "../refusal-message";

// The Make it row's choices and what follows from them (board 3a). The components hold no rules.

export type MakeChoice = { modelId: ClipModelId; shape: ClipShape; avatar: ClipAvatar | null; skipped: string[] };
/** One of the brand's avatars that can be picked for this model. */
export type BrandAvatarChoice = { id: string; name: string; url: string };

/** What the row starts from: the reel's newest clip when it has one (Make it again, Try again), else the defaults. */
export function initialChoice(reel: Pick<Reel, "clips">): MakeChoice {
  const clip = latestClip(reel.clips);
  if (!clip) return { modelId: CLIP_DEFAULT_MODEL, shape: CLIP_DEFAULT_SHAPE, avatar: null, skipped: [] };
  return {
    modelId: isClipModel(clip.modelId) ? clip.modelId : CLIP_DEFAULT_MODEL,
    shape: clip.shape, avatar: clip.avatar, skipped: [...clip.skipped],
  };
}

/** Another model: the avatar stays when it can go to that model, else it is cleared. */
export function withModel(choice: MakeChoice, modelId: ClipModelId, madeWithSeedream: boolean): MakeChoice {
  const avatar = choice.avatar && avatarFits(modelId, choice.avatar, madeWithSeedream) ? choice.avatar : null;
  return { ...choice, modelId, avatar };
}

/** The brand's avatars that can be picked: those with a front, and on Seedance only those made with Seedream. */
function brandAvatarChoices(avatars: readonly Avatar[], modelId: ClipModelId): BrandAvatarChoice[] {
  return avatars.flatMap((a) =>
    a.front && a.archivedAt === null && (takesPhoto(modelId) || madeWithSeedream(a.front.source)) ? [{ id: a.id, name: a.name, url: a.front.url }] : []);
}

/** What Make it sends for the avatar: named, never its address for a brand avatar. */
function sentAvatar(avatar: ClipAvatar | null): MakeClipBody["avatar"] {
  if (!avatar) return null;
  return avatar.kind === "avatar" ? { kind: "avatar", avatarId: avatar.avatarId } : { kind: "picture", url: avatar.url };
}

/** The row's state. `avatars` is the brand's list, read once for the page. */
export function useMakeIt(reel: Reel, clientId: string, batchId: string, avatars: readonly Avatar[]) {
  const [choice, setChoice] = useState(() => initialChoice(reel));
  const models = useClipModels();
  const makeClip = useMakeClip(clientId, batchId);
  const createReelAvatar = useCreateReelAvatar(clientId);
  const uploadPicture = useUploadProductPicture(clientId);

  const isSeedream = (avatar: ClipAvatar | null) =>
    avatar?.kind === "avatar" && avatars.some((a) => a.id === avatar.avatarId && a.front !== null && madeWithSeedream(a.front.source));
  const model = models.find((m) => m.id === choice.modelId) ?? null;
  // Only a person on screen has an avatar part (D697).
  const avatar = needsAvatar(reel.onScreen) ? choice.avatar : null;
  const images = clipReferences({ modelId: choice.modelId, pictures: reel.pictures, skipped: choice.skipped, avatar }).urls.length;
  const cost = useClipCredits(choice.modelId, clipSeconds(reel.shots), images);
  const refusal = model ? clipRefusal({
    reel, modelId: choice.modelId, label: model.label, limits: model.limits, avatar, pictureCount: reel.pictures.length, skipped: choice.skipped,
  }) : null;

  const setAvatar = (next: ClipAvatar) => setChoice((c) => ({ ...c, avatar: next }));

  function make() {
    if (refusal || cost === null || makeClip.isPending) return;
    makeClip.mutate(
      { reelId: reel.id, modelId: choice.modelId, shape: choice.shape, avatar: sentAvatar(avatar), skipped: choice.skipped },
      { onError: (e) => toast.error(refusalMessage(e)) },
    );
  }

  function createAvatar() {
    createReelAvatar.mutate(reel.id, {
      onSuccess: ({ avatar: made }) => { if (made.front) setAvatar({ kind: "avatar", avatarId: made.id, url: made.front.url }); },
      onError: (e) => toast.error(refusalMessage(e)),
    });
  }

  function upload(file: File) {
    const problem = pictureProblem(file, 0);
    if (problem) return void toast.error(problem);
    uploadPicture.mutate({ file }, {
      onSuccess: ({ url }) => setAvatar({ kind: "picture", url }),
      onError: (e) => toast.error(e.message),
    });
  }

  return {
    choice,
    setModel: (modelId: ClipModelId) => setChoice((c) => withModel(c, modelId, isSeedream(c.avatar))),
    setShape: (shape: ClipShape) => setChoice((c) => ({ ...c, shape })),
    setAvatar,
    toggleSkipped: (url: string) => setChoice((c) => ({
      ...c, skipped: c.skipped.includes(url) ? c.skipped.filter((u) => u !== url) : [...c.skipped, url],
    })),
    models,
    brandAvatars: brandAvatarChoices(avatars, choice.modelId),
    refusal,
    cost,
    make,
    making: makeClip.isPending,
    createAvatar,
    creatingAvatar: createReelAvatar.isPending,
    upload,
    uploading: uploadPicture.isPending,
  };
}
