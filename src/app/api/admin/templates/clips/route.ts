import * as z from "zod";
import { requireSuperAdmin } from "@/lib/auth/require-super-admin";
import { apiError, apiOk, withTryCatch } from "@/lib/api/route-helpers";
import { publicUrlFor } from "@/lib/storage";
import { isTemplateClipPath } from "@/lib/storage/paths";

// POST /api/admin/templates/clips { path } → { clipUrl }
// The last hop of a concept video's upload (D650). Nothing is stored here: a video belongs to a
// concept only when the admin saves the concept. The URL is built on the server from a path this
// app could have signed, so the browser cannot hand back a file from anywhere else. Super admin only.

const Body = z.object({ path: z.string() });

export async function POST(req: Request) {
  await requireSuperAdmin();
  return withTryCatch("Could not finish the upload. Try again.", async () => {
    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success || !isTemplateClipPath(parsed.data.path)) return apiError("Upload the video again.", 400);
    return apiOk({ clipUrl: publicUrlFor(parsed.data.path) });
  });
}
