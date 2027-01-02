import * as z from "zod";
import { requireSuperAdmin } from "@/lib/auth/require-super-admin";
import { apiError, apiOk } from "@/lib/api/route-helpers";
import { isTemplateClipUrl } from "@/lib/storage";
import { PULL_NOT_A_LINK } from "@/lib/templates/constants";
import { parseInstagramUrl } from "@/lib/templates/pull/instagram";
import { parsePinUrl } from "@/lib/templates/pull/pin";
import type { PullJobInput } from "@/lib/templates/pull/types";
import { COULD_NOT_START_PULL, startClipPull } from "@/lib/templates/pull/start";

// POST /api/admin/templates/pulls { pinUrl } | { instagramUrl } | { clipUrl } → 202 { jobId }
// Starts getting a concept's video (spec §4): a public pin link or Instagram reel link (D741) is
// fetched, stored and measured; a video already uploaded to this app is only measured. Anything else is refused here, before a
// job exists. Super admin only.

const Body = z.union([
  z.strictObject({ pinUrl: z.string().max(2048) }),
  z.strictObject({ instagramUrl: z.string().max(2048) }),
  z.strictObject({ clipUrl: z.string().max(2048) }),
]);

export async function POST(req: Request) {
  const admin = await requireSuperAdmin();
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return apiError(PULL_NOT_A_LINK, 400);
  let input: PullJobInput;
  if ("pinUrl" in parsed.data) {
    const pin = parsePinUrl(parsed.data.pinUrl);
    if (!pin) return apiError(PULL_NOT_A_LINK, 400);
    input = { pinUrl: pin.href };
  } else if ("instagramUrl" in parsed.data) {
    const reel = parseInstagramUrl(parsed.data.instagramUrl);
    if (!reel) return apiError(PULL_NOT_A_LINK, 400);
    input = { instagramUrl: reel.href };
  } else {
    if (!isTemplateClipUrl(parsed.data.clipUrl)) return apiError("Upload the video again.", 400);
    input = { clipUrl: parsed.data.clipUrl };
  }
  try {
    return apiOk(await startClipPull({ input, orgId: admin.orgId, userId: admin.userId }), 202);
  } catch (e) {
    console.error("[api] could not start a pull", e);
    return apiError(COULD_NOT_START_PULL, 502);
  }
}
