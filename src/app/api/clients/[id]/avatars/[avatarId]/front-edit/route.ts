import { z } from "zod";
import { apiError, apiOk, withClient, withTryCatch } from "@/lib/api/route-helpers";
import { getAvatar } from "@/lib/db/avatars";
import { sumAvatarCredits } from "@/lib/db/generations";
import { CreditLimitError } from "@/lib/db/credit-transactions";
import { runAvatarGeneration } from "@/lib/avatars/generate";
import { buildAvatarLookEditPrompt } from "@/lib/avatars/generation";
import { generationToCandidate } from "@/lib/avatars/rows";
import { getAiCatalog } from "@/lib/ai-models/catalog";
import { imageRun } from "@/lib/image-gen/image-run";
import { ModelRefusedError } from "@/lib/ai-models/runnable";
import { AVATAR_FRONT_ASPECT, AVATAR_SHEET_GUIDANCE_MAX } from "@/lib/avatars/constants";

// One image can take over a minute on some models.
export const maxDuration = 300;

type Ctx = { params: Promise<{ id: string; avatarId: string }> };

const EditSchema = z.object({
  modelId: z.string().min(1),
  /** The Profile sheet step's direction, applied to the look too. */
  change: z.string().trim().min(1).max(AVATAR_SHEET_GUIDANCE_MAX),
  batchId: z.string().min(1).max(64),
});

const REAL_PERSON = "A photo of a real person can't be changed here. Upload a new photo in the Look step instead.";

// POST …/front-edit — D651: the current front, changed as the operator says ("Also apply this to
// the look"), made as ONE new front candidate with the front as its reference. It is not picked
// here: the browser picks it through …/front, the one place a front changes (its precondition,
// stale sheet and person type), and it stays in the Look step's results either way.
//
// Only a generated front: an edited photo would come back "generated", and picking it would make a
// real person's face read as generic (consent cleared, offered to Seedance).
export async function POST(req: Request, { params }: Ctx) {
  const { avatarId } = await params;
  return withClient(req, params, { need: "generate" }, async (clientId, client, caller) =>
    withTryCatch("Could not change the look.", async () => {
      const parsed = EditSchema.safeParse(await req.json().catch(() => null));
      if (!parsed.success) {
        const tooLong = parsed.error.issues.some((i) => i.path[0] === "change" && i.code === "too_big");
        return apiError(tooLong ? `Keep the direction under ${AVATAR_SHEET_GUIDANCE_MAX} characters.` : "Say what to change and choose a model.", 400);
      }
      const { modelId, change, batchId } = parsed.data;
      const [catalog, avatar] = await Promise.all([getAiCatalog(), getAvatar(clientId, avatarId)]);
      const run = imageRun(catalog, modelId);
      if (!run.ok) return apiError(run.message, 400);
      if (!avatar || avatar.archivedAt) return apiError("Avatar not found.", 404);
      if (!avatar.front) return apiError("Pick a look before changing it.", 400);
      if (avatar.front.source.kind !== "generated") return apiError(REAL_PERSON, 400);

      try {
        const { generation, creditsCharged } = await runAvatarGeneration({
          clientId, avatarId, orgId: client.org_id, userId: caller.userId, userEmail: caller.email,
          slot: "front", modelId, aspect: AVATAR_FRONT_ASPECT,
          prompt: buildAvatarLookEditPrompt(change), referenceUrls: [avatar.front.url], batchId,
        });
        const candidate = generationToCandidate(generation);
        if (!candidate) return apiError("The new look was generated but could not be read back.", 500);
        // Best-effort, as …/generations: the image is paid for, so a failed total is not an error.
        const spentCredits = await sumAvatarCredits(avatarId).catch(() => null);
        return apiOk({ candidate, creditsCharged, spentCredits }, 201);
      } catch (e) {
        if (e instanceof CreditLimitError) return apiError(e.message, 402);
        if (e instanceof ModelRefusedError) return apiError(e.message, 400);
        return apiError(e instanceof Error ? e.message : "Image generation failed", 500);
      }
    }),
  );
}
