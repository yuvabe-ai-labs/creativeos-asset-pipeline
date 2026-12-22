import { randomUUID } from "node:crypto";
import * as z from "zod";
import { requireSuperAdmin } from "@/lib/auth/require-super-admin";
import { apiError, apiOk, withTryCatch } from "@/lib/api/route-helpers";
import { signTemplateClip } from "@/lib/storage";
import { TEMPLATE_CLIP_EXTENSIONS, TEMPLATE_CLIP_MAX_LABEL, TEMPLATE_CLIP_MAX_SIZE } from "@/lib/templates/constants";

// POST /api/admin/templates/clips/sign { filename, contentType, size } → { signedUrl, path, url }
// Authorizes the browser to PUT a concept's video straight to storage (D658); the bytes never
// pass through this route. The file's id is made here, never taken from the browser. Super admin only.

const Body = z.object({ filename: z.string().min(1), contentType: z.string(), size: z.number().positive() });
const NOT_A_VIDEO = "Upload a video: mp4, mov or webm.";

export async function POST(req: Request) {
  await requireSuperAdmin();
  return withTryCatch("Could not start the upload. Try again.", async () => {
    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return apiError(NOT_A_VIDEO, 400);
    const { filename, contentType, size } = parsed.data;
    const ext = filename.split(".").pop()?.toLowerCase() ?? "";
    if (!(TEMPLATE_CLIP_EXTENSIONS as readonly string[]).includes(ext) || !contentType.startsWith("video/")) return apiError(NOT_A_VIDEO, 400);
    if (size > TEMPLATE_CLIP_MAX_SIZE) return apiError(`That video is over ${TEMPLATE_CLIP_MAX_LABEL}. Upload a shorter or smaller one.`, 400);
    return apiOk(await signTemplateClip({ id: randomUUID(), ext, contentType }));
  });
}
