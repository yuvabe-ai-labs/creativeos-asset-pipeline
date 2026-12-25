import "server-only";
import type { Reel } from "../schema";
import { AVATAR_FRONT_ASPECT, AVATAR_STYLES, SEEDANCE_FACE_MODEL_ID } from "@/lib/avatars/constants";
import { runAvatarGeneration } from "@/lib/avatars/generate";
import { buildAvatarFrontPrompt } from "@/lib/avatars/generation";
import { generationToImage } from "@/lib/avatars/rows";
import type { Avatar } from "@/lib/avatars/schema";
import { frontChangePatch, withStatus } from "@/lib/avatars/utils";
import { archiveAvatar, createDraftAvatar, updateAvatar } from "@/lib/db/avatars";
import { getReelForRun } from "@/lib/db/reels";
import { ModelRefusedError } from "@/lib/ai-models/runnable";
import { CreditLimitError } from "@/lib/db/credit-transactions";
import type { GenerationRow } from "@/lib/db/types";
import { ClipRefused } from "./refused";

/** Create avatar (D706): one brand avatar from a reel's Who, with one paid picture. */
export const AVATAR_FAILED = "Could not create the avatar. Nothing was charged. Try again.";
/** The picture was paid for but the avatar could not take it: the avatar is kept, with the picture on it. */
export const AVATAR_NOT_SET = "The avatar's picture was made and charged, but could not be set. Open it in Avatars to use it.";
const NAME_MAX = 60;

const whoOf = (angle: Reel["angle"]) => angle.find((a) => a.key === "who")?.value.trim() ?? "";

/** The angle's "who" answer, else the reel's title; cut to 60 characters. */
export function reelAvatarName(reel: Pick<Reel, "angle" | "title">): string {
  return (whoOf(reel.angle) || reel.title).slice(0, NAME_MAX);
}

/** How many shots the picture model reads to tell who the person is. */
const SHOTS_READ = 6;

/** The person of this reel, described for a portrait. The "who" answer is an audience ("People with
 *  dry skin"), not a look: sent alone it gave a person of any gender, undressed to show the skin. So
 *  it goes in as who the reel is for, the shots say who the person is (their gender and age come
 *  from "She smiles"), and the clothes are always stated. */
function reelPersonDescription(reel: Pick<Reel, "angle" | "place" | "shots">): string {
  const who = whoOf(reel.angle);
  const seen = reel.shots.slice(0, SHOTS_READ)
    .map((s) => [s.text.happens, s.text.movement].map((t) => t.trim().replace(/\.+$/, "")).filter(Boolean).join(". "))
    .filter(Boolean);
  return [
    "A portrait of the one person who appears in a short product reel.",
    who ? `The reel is for: ${who}. This person is an ordinary, healthy-looking one of them.` : `The reel is set in: ${reel.place}.`,
    seen.length
      ? `What this person does in the reel, to tell their gender and age from (draw none of it): ${seen.join("; ")}.`
      : "",
    "Fully dressed in plain everyday clothes, a simple top with sleeves, shoulders, chest and stomach covered.",
    "No product, no skin condition shown.",
  ].filter(Boolean).join(" ");
}

export function reelAvatarPrompt(reel: Pick<Reel, "angle" | "place" | "shots">): string {
  return buildAvatarFrontPrompt({ description: reelPersonDescription(reel), attributes: {}, styleId: AVATAR_STYLES[0].id });
}

/** One draft avatar and one paid picture, charged to the avatar and the reel. If the picture fails the
 *  billed run has already refunded, so the empty draft is archived and the person is told so. */
export async function createReelAvatar(
  args: { orgId: string; clientId: string; reelId: string; userId: string; userEmail: string | null },
): Promise<Avatar> {
  const found = await getReelForRun(args.reelId);
  if (!found || found.reel.clientId !== args.clientId) throw new ClipRefused("Reel not found.", 404);
  const { reel } = found;

  const draft = await createDraftAvatar({ clientId: args.clientId, userId: args.userId, name: reelAvatarName(reel) });

  // Phase 1: the billed picture. A failure here has already been refunded, so the empty draft goes.
  let generation: GenerationRow;
  try {
    ({ generation } = await runAvatarGeneration({
      clientId: args.clientId, avatarId: draft.id, reelId: args.reelId, orgId: args.orgId,
      userId: args.userId, userEmail: args.userEmail, slot: "front", modelId: SEEDANCE_FACE_MODEL_ID,
      aspect: AVATAR_FRONT_ASPECT, prompt: reelAvatarPrompt(reel), referenceUrls: [], batchId: null,
    }));
  } catch (e) {
    await archiveAvatar(args.clientId, draft.id).catch((err) => console.error("[createReelAvatar] archive failed", err));
    // A refusal says its own sentence (the credit limit, a model that cannot run); retrying will not help.
    if (e instanceof CreditLimitError || e instanceof ModelRefusedError) throw e;
    console.error("[createReelAvatar]", e);
    throw new Error(AVATAR_FAILED);
  }

  // Phase 2: the picture is paid for. Whatever fails now, the avatar stays: the Studio lists the picture on it.
  try {
    const image = generationToImage(generation);
    if (!image) throw new Error("The picture could not be read back.");
    // The same patch the Studio's "use this picture" makes: generic, no consent, sheet stale.
    const avatar = await updateAvatar(args.clientId, draft.id, withStatus(draft, frontChangePatch(draft, image)));
    if (!avatar) throw new Error("The avatar could not be updated.");
    return avatar;
  } catch (e) {
    console.error("[createReelAvatar] picture paid but not set", e);
    throw new Error(AVATAR_NOT_SET);
  }
}
