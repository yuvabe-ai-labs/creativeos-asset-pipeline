import * as z from "zod";
import { requireSuperAdmin } from "@/lib/auth/require-super-admin";
import { apiError, apiOk, withTryCatch } from "@/lib/api/route-helpers";
import { getClipPullStatus } from "@/lib/templates/pull/status";

// GET /api/admin/templates/pulls/:jobId → { status, phase, error, pulled }
// What the concept page polls while a video is got (spec §4). Super admin only.
export async function GET(_req: Request, { params }: { params: Promise<{ jobId: string }> }) {
  await requireSuperAdmin();
  const { jobId } = await params;
  if (!z.uuid().safeParse(jobId).success) return apiError("Not found", 404);
  return withTryCatch("Could not check on the video.", async () => {
    const status = await getClipPullStatus(jobId);
    return status ? apiOk(status) : apiError("Not found", 404);
  });
}
