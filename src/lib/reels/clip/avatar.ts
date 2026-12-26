import "server-only";
import { AVATAR_FRONT_ASPECT, SEEDANCE_FACE_MODEL_ID } from "@/lib/avatars/constants";
import { ModelRefusedError } from "@/lib/ai-models/runnable";
import { CreditLimitError } from "@/lib/db/credit-transactions";
import { getReelForRun } from "@/lib/db/reels";
import { runBilledImageGeneration } from "@/lib/image-gen/billed-run";
import { uploadReelPerson } from "@/lib/storage";
import { extForContentType } from "@/lib/storage/paths";
import { REEL_PERSON_SLOT } from "../constants";
import type { Reel, ReelPerson } from "../schema";
import { reelAvatarPromptFor, reelPersonDescription } from "./avatar-description";
import { ClipRefused } from "./refused";

// The reel's avatar (D715): one picture of the person on screen, made for the reel and kept with
// it, like a sketch is. It is one more picture the reel is drawn and made from. It is not one of
// the brand's avatars: nothing is added to Avatars, and no other reel can use it.

export const AVATAR_FAILED = "Could not create the avatar. Nothing was charged. Try again.";

type Deps = { run?: typeof runBilledImageGeneration };

/** One paid picture of the reel's person, charged to the reel. The billed run reserves, makes,
 *  stores and settles, and refunds when anything fails. The newest one is the reel's person, so
 *  creating again is the same call. `description` is the person in a person's own words; empty,
 *  the reel's own description is used. Made on the model whose pictures Seedance takes. */
export async function makeReelPerson(
  args: { reel: Reel; orgId: string; userId: string | null; userEmail: string | null; description?: string },
  deps: Deps = {},
): Promise<ReelPerson> {
  const run = deps.run ?? runBilledImageGeneration;
  const { reel } = args;
  const description = args.description?.trim() || reelPersonDescription(reel);
  const prompt = reelAvatarPromptFor(description);
  try {
    const { generation } = await run({
      owner: { reelId: reel.id }, orgId: args.orgId, clientId: reel.clientId, userId: args.userId, userEmail: args.userEmail,
      modelId: SEEDANCE_FACE_MODEL_ID, aspect: AVATAR_FRONT_ASPECT, prompt, referenceUrls: [],
      inputsSnapshot: { slot: REEL_PERSON_SLOT, description, prompt },
      store: (body, mimeType) =>
        uploadReelPerson({ clientId: reel.clientId, reelId: reel.id, ext: extForContentType(mimeType), body, contentType: mimeType }),
    });
    if (!generation.output_snapshot) throw new Error("The picture could not be read back.");
    return { url: generation.output_snapshot, description };
  } catch (e) {
    // A refusal says its own sentence (the credit limit, a model that cannot run); retrying will not help.
    if (e instanceof CreditLimitError || e instanceof ModelRefusedError) throw e;
    console.error("[reel-avatar]", { reelId: reel.id, error: e });
    throw new Error(AVATAR_FAILED);
  }
}

/** Create avatar and Create again, from the board: the reel is read and checked to be this brand's. */
export async function createReelAvatar(
  args: { orgId: string; clientId: string; reelId: string; userId: string; userEmail: string | null; description?: string },
  deps: Deps = {},
): Promise<ReelPerson> {
  const found = await getReelForRun(args.reelId);
  if (!found || found.reel.clientId !== args.clientId) throw new ClipRefused("Reel not found.", 404);
  return makeReelPerson({ reel: found.reel, orgId: args.orgId, userId: args.userId, userEmail: args.userEmail, description: args.description }, deps);
}
