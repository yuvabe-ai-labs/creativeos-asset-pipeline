"use client";

import { useState } from "react";
import { toast } from "sonner";
import { useUploadProductPicture } from "@/hooks/queries/products";
import { useClipCredits, useClipModels, useCreateReelAvatar, useMakeClip } from "@/hooks/queries/reels";
import type { Avatar } from "@/lib/avatars/schema";
import { pictureProblem } from "@/lib/products/read/view";
import {
  CLIP_DEFAULT_MODEL, CLIP_DEFAULT_RESOLUTION, CLIP_DEFAULT_SHAPE, CLIP_SHAPES, avatarFits, clipResolution, isClipModel, madeWithSeedream, takesPhoto, type ClipModelId,
} from "@/lib/reels/clip/models";
import { reelPersonDescription } from "@/lib/reels/clip/avatar-description";
import { clipReferences, clipRefusal, clipSeconds, needsAvatar } from "@/lib/reels/clip/request";
import { CLIP_FAILED } from "@/lib/reels/constants";
import { latestClip } from "@/lib/reels/rules";
import type { ClipAvatar, ClipShape, MakeClipBody, Reel } from "@/lib/reels/schema";
import { refusalMessage } from "../refusal-message";

// The Make it row's choices and what follows from them (board 3a). The components hold no rules.

export type MakeChoice = { modelId: ClipModelId; shape: ClipShape;
  /** The resolution asked for. What is made is settled against the model chosen (clipResolution). */
  resolution: string;
  avatar: ClipAvatar | null; skipped: string[] };
/** One of the brand's avatars that can be picked for this model. */
export type BrandAvatarChoice = { id: string; name: string; url: string };
/** Why a press is off while only its price is still being worked out. */
export const COST_PENDING = "Working out the cost…";

/** A brand avatar that can still be used: listed, not archived, with a front. */
const usable = (a: Avatar): a is Avatar & { front: NonNullable<Avatar["front"]> } => a.front !== null && a.archivedAt === null;

/** What the row starts from: the reel's newest clip when it has one (Make it again, Try again), else
 *  the defaults, with the reel's own person as the avatar when it has one (D715). Pictures no longer the reel's are no longer unticked; once the brand's avatars are
 *  known (`avatars`), a brand avatar no longer among them is dropped. */
export function initialChoice(reel: Pick<Reel, "clips" | "pictures"> & { person?: Reel["person"] }, avatars?: readonly Avatar[]): MakeChoice {
  const clip = latestClip(reel.clips);
  if (!clip) {
    const avatar: ClipAvatar | null = reel.person ? { kind: "picture", url: reel.person.url } : null;
    return { modelId: CLIP_DEFAULT_MODEL, shape: CLIP_DEFAULT_SHAPE, resolution: CLIP_DEFAULT_RESOLUTION, avatar, skipped: [] };
  }
  const { avatar } = clip;
  const gone = avatar?.kind === "avatar" && avatars !== undefined && !avatars.some((a) => a.id === avatar.avatarId && usable(a));
  return {
    modelId: isClipModel(clip.modelId) ? clip.modelId : CLIP_DEFAULT_MODEL,
    shape: clip.shape,
    // A clip made before the resolution was kept starts from 1080p, like a first clip.
    resolution: clip.resolution ?? CLIP_DEFAULT_RESOLUTION,
    avatar: gone ? null : avatar,
    skipped: clip.skipped.filter((u) => reel.pictures.includes(u)),
  };
}

/** Another model: the avatar stays when it can go to that model, else it is cleared. */
export function withModel(choice: MakeChoice, modelId: ClipModelId, madeWithSeedream: boolean): MakeChoice {
  const avatar = choice.avatar && avatarFits(modelId, madeWithSeedream) ? choice.avatar : null;
  return { ...choice, modelId, avatar };
}

/** Another avatar: set only when it can go to the chosen model, else the choice is left as it is
 *  (a photo that lands after the model was switched to Seedance is not taken). */
export function withAvatar(choice: MakeChoice, avatar: ClipAvatar, madeWithSeedream: boolean): MakeChoice {
  return avatarFits(choice.modelId, madeWithSeedream) ? { ...choice, avatar } : choice;
}

/** The brand's avatars that can be picked: usable ones, and on Seedance only those made with Seedream. */
function brandAvatarChoices(avatars: readonly Avatar[], modelId: ClipModelId): BrandAvatarChoice[] {
  return avatars.flatMap((a) =>
    usable(a) && (takesPhoto(modelId) || madeWithSeedream(a.front.source)) ? [{ id: a.id, name: a.name, url: a.front.url }] : []);
}

/** What Make it sends for the avatar: named, never its address for a brand avatar. */
function sentAvatar(avatar: ClipAvatar | null): MakeClipBody["avatar"] {
  if (!avatar) return null;
  return avatar.kind === "avatar" ? { kind: "avatar", avatarId: avatar.avatarId } : { kind: "picture", url: avatar.url };
}

/** The row's state. `avatars` is the brand's list, read once for the page; undefined while it is not known. */
export function useMakeIt(reel: Reel, clientId: string, batchId: string, avatars?: readonly Avatar[]) {
  const [choice, setChoice] = useState(() => initialChoice(reel, avatars));
  const models = useClipModels();
  const makeClip = useMakeClip(clientId, batchId);
  const createReelAvatar = useCreateReelAvatar(clientId, batchId);
  // The reel's person as created here since the page was read: the reel catches up on its next read.
  const [justMade, setJustMade] = useState<{ url: string; description: string }[]>([]);
  const uploadPicture = useUploadProductPicture(clientId);
  const list = avatars ?? [];

  // The reel's own person is made on the Seedream model, so it goes to Seedance; a photo never does.
  const isOwnPerson = (url: string) => reel.person?.url === url || justMade.some((p) => p.url === url);
  const isSeedream = (avatar: ClipAvatar | null) => avatar?.kind === "picture"
    ? isOwnPerson(avatar.url)
    : avatar?.kind === "avatar" && list.some((a) => a.id === avatar.avatarId && a.front !== null && madeWithSeedream(a.front.source));
  const model = models.find((m) => m.id === choice.modelId) ?? null;
  // Only a person on screen has an avatar part (D706).
  const hasAvatarPart = needsAvatar(reel.onScreen);
  const avatar = hasAvatarPart ? choice.avatar : null;
  const images = clipReferences({ modelId: choice.modelId, pictures: reel.pictures, skipped: choice.skipped, avatar }).urls.length;
  // What the chosen model will make: the resolution asked for when it offers it, else 1080p, else its own.
  const resolutions = model?.resolutions ?? [];
  const resolution = clipResolution(resolutions, choice.resolution, model?.ownResolution) ?? null;
  const cost = useClipCredits(choice.modelId, clipSeconds(reel.shots), images, resolution ?? undefined);
  const refusal = model ? clipRefusal({
    reel, modelId: choice.modelId, label: model.label, limits: model.limits, avatar, pictureCount: reel.pictures.length, skipped: choice.skipped,
  }) : null;
  const brandAvatars = brandAvatarChoices(list, choice.modelId);
  const newest = latestClip(reel.clips);
  const failedClip = newest?.status === "failed" ? newest : null;

  // The reel's person now: the one just created here, else the one the page read.
  const person = justMade[justMade.length - 1] ?? reel.person;

  // Every way an avatar is set goes through withAvatar, checked against the model chosen when it lands.
  const setAvatar = (next: ClipAvatar, seedream: boolean) => setChoice((c) => withAvatar(c, next, seedream));

  function make() {
    if (refusal || cost === null || makeClip.isPending) return;
    makeClip.mutate(
      { reelId: reel.id, modelId: choice.modelId, shape: choice.shape, ...(resolution ? { resolution } : {}), avatar: sentAvatar(avatar), skipped: choice.skipped },
      { onError: (e) => toast.error(refusalMessage(e)) },
    );
  }

  /** Creates the reel's person from the words in the box. Each press makes a new picture; the newest is the reel's. */
  function createAvatar(description: string) {
    createReelAvatar.mutate({ reelId: reel.id, description: description.trim() || undefined }, {
      onSuccess: ({ person: next }) => {
        setJustMade((made) => [...made, next]);
        setAvatar({ kind: "picture", url: next.url }, true);
      },
      onError: (e) => toast.error(refusalMessage(e)),
    });
  }

  function upload(file: File) {
    const problem = pictureProblem(file, 0);
    if (problem) return void toast.error(problem);
    uploadPicture.mutate({ file }, {
      onSuccess: ({ url }) => setAvatar({ kind: "picture", url }, false),
      onError: (e) => toast.error(e.message),
    });
  }

  const offered = model?.shapes;
  return {
    choice,
    setModel: (modelId: ClipModelId) => setChoice((c) => withModel(c, modelId, isSeedream(c.avatar))),
    setShape: (shape: ClipShape) => setChoice((c) => ({ ...c, shape })),
    /** The resolution the clip will be made at; null when the model's row names none. */
    resolution,
    /** The model's other resolutions, behind the arrow. */
    otherResolutions: resolutions.filter((r) => r !== resolution),
    setResolution: (next: string) => setChoice((c) => ({ ...c, resolution: next })),
    toggleSkipped: (url: string) => setChoice((c) => ({
      ...c, skipped: c.skipped.includes(url) ? c.skipped.filter((u) => u !== url) : [...c.skipped, url],
    })),
    /** The reel has a person on screen, so it has an avatar part. */
    hasAvatarPart,
    /** The chosen model takes a photo of a person (all but Seedance). */
    takesPhoto: takesPhoto(choice.modelId),
    modelOptions: models.map((o) => ({ value: o.id, label: o.label, available: true })),
    /** A shape the model's catalog row does not offer can't be chosen. */
    shapeOptions: CLIP_SHAPES.map((s) => ({ value: s.id as ClipShape, label: s.label, available: offered?.includes(s.id) ?? true })),
    isSent: (url: string) => !choice.skipped.includes(url),
    chosenPicture: avatar?.kind === "picture" ? avatar.url : null,
    /** The reel's own person, to choose again after another avatar was picked; null when it has none. */
    person,
    personChosen: avatar?.kind === "picture" && person !== null && avatar.url === person.url,
    pickPerson: () => { if (person) setAvatar({ kind: "picture", url: person.url }, true); },
    chosenBrandAvatar: avatar?.kind === "avatar" ? avatar.avatarId : null,
    pickPicture: (url: string) => setAvatar({ kind: "picture", url }, isOwnPerson(url)),
    pickBrandAvatar: (id: string) => {
      const picked = brandAvatars.find((a) => a.id === id);
      if (picked) setAvatar({ kind: "avatar", avatarId: picked.id, url: picked.url }, isSeedream({ kind: "avatar", avatarId: picked.id, url: picked.url }));
    },
    models,
    brandAvatars,
    refusal,
    cost,
    /** Why Make it is off, when it is: the first refusal, else a price not yet known. */
    makeReason: refusal ?? (cost === null ? COST_PENDING : null),
    make,
    making: makeClip.isPending,
    /** Why the reel's newest clip failed, when it did: said on the board until another clip is started. */
    lastFailure: failedClip ? failedClip.error ?? CLIP_FAILED : null,
    createAvatar,
    creatingAvatar: createReelAvatar.isPending,
    /** The reel has a person already, so the button makes another (Create again). */
    createsAgain: person !== null,
    /** What the box starts with: the description the reel's person was made from, else the reel's own. */
    avatarDescription: person?.description || reelPersonDescription(reel),
    upload,
    uploading: uploadPicture.isPending,
  };
}
