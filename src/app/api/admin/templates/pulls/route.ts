import * as z from "zod";
import { requireSuperAdmin } from "@/lib/auth/require-super-admin";
import { apiError, apiOk } from "@/lib/api/route-helpers";
import { isTemplateClipUrl } from "@/lib/storage";
import { PULL_NOT_A_PIN } from "@/lib/templates/constants";
import { parsePinUrl } from "@/lib/templates/pull/pin";
import { COULD_NOT_START_PULL, startClipPull } from "@/lib/templates/pull/start";

// POST /api/admin/templates/pulls { pinUrl } | { clipUrl } → 202 { jobId }
// Starts getting a concept's video (spec §4): a public pin link is fetched, stored and measured; a
// video already uploaded to this app is only measured. Anything else is refused here, before a
// job exists. Super admin only.

const Body = z.union([z.strictObject({ pinUrl: z.string().max(2048) }), z.strictObject({ clipUrl: z.string().max(2048) })]);

export async function POST(req: Request) {
  const admin = await requireSuperAdmin();
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return apiError(PULL_NOT_A_PIN, 400);
  let input: { pinUrl: string } | { clipUrl: string };
  if ("pinUrl" in parsed.data) {
    const pin = parsePinUrl(parsed.data.pinUrl);
    if (!pin) return apiError(PULL_NOT_A_PIN, 400);
    input = { pinUrl: pin.href };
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
