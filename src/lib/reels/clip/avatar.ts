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
import { ClipRefused } from "./refused";

/** Create avatar (D697): one brand avatar from a reel's Who, with one paid picture. */
export const AVATAR_FAILED = "Could not create the avatar. Nothing was charged. Try again.";
const NAME_MAX = 60;

const whoOf = (angle: Reel["angle"]) => angle.find((a) => a.key === "who")?.value.trim() ?? "";

/** The angle's "who" answer, else the reel's title; cut to 60 characters. */
export function reelAvatarName(reel: Pick<Reel, "angle" | "title">): string {
  return (whoOf(reel.angle) || reel.title).slice(0, NAME_MAX);
}

export function reelAvatarPrompt(reel: Pick<Reel, "angle" | "place">): string {
  return buildAvatarFrontPrompt({ description: whoOf(reel.angle) || reel.place, attributes: {}, styleId: AVATAR_STYLES[0].id });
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
  try {
    const { generation } = await runAvatarGeneration({
      clientId: args.clientId, avatarId: draft.id, reelId: args.reelId, orgId: args.orgId,
      userId: args.userId, userEmail: args.userEmail, slot: "front", modelId: SEEDANCE_FACE_MODEL_ID,
      aspect: AVATAR_FRONT_ASPECT, prompt: reelAvatarPrompt(reel), referenceUrls: [], batchId: null,
    });
    const image = generationToImage(generation);
    if (!image) throw new Error("The picture could not be read back.");
    // The same patch the Studio's "use this picture" makes: generic, no consent, sheet stale.
    const avatar = await updateAvatar(args.clientId, draft.id, withStatus(draft, frontChangePatch(draft, image)));
    if (!avatar) throw new Error("The avatar vanished.");
    return avatar;
  } catch (e) {
    console.error("[createReelAvatar]", e);
    await archiveAvatar(args.clientId, draft.id).catch(() => null);
    throw new Error(AVATAR_FAILED);
  }
}
