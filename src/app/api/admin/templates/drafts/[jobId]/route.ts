import { requireSuperAdmin } from "@/lib/auth/require-super-admin";
import { apiError, apiOk, withTryCatch } from "@/lib/api/route-helpers";
import { getConceptDraftStatus } from "@/lib/templates/draft/status";

// GET /api/admin/templates/drafts/:jobId → { status, phase, error, draft }
// What the concept page polls while a video is read (D650). Super admin only.
export async function GET(_req: Request, { params }: { params: Promise<{ jobId: string }> }) {
  await requireSuperAdmin();
  const { jobId } = await params;
  return withTryCatch("Could not check on the reading.", async () => {
    const status = await getConceptDraftStatus(jobId);
    return status ? apiOk(status) : apiError("Not found", 404);
  });
}
