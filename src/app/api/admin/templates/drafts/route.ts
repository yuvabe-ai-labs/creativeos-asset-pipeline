import * as z from "zod";
import { requireSuperAdmin } from "@/lib/auth/require-super-admin";
import { apiError, apiOk } from "@/lib/api/route-helpers";
import { isTemplateClipUrl } from "@/lib/storage";
import { ConceptSourceSchema } from "@/lib/templates/schema";
import { parseConceptLink } from "@/lib/templates/pull/link";
import { COULD_NOT_START, startConceptDraft } from "@/lib/templates/draft/start";

// POST /api/admin/templates/drafts { categoryId, clipUrl, source? } → 202 { jobId }
// Starts reading one uploaded video into a concept draft (D658). The reading is slow and paid,
// so it runs in the background; the concept page polls the job. Super admin only.

const Body = z.object({ categoryId: z.uuid(), clipUrl: z.string(), source: ConceptSourceSchema.nullable().default(null) });

export async function POST(req: Request) {
  const admin = await requireSuperAdmin();
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success || !isTemplateClipUrl(parsed.data.clipUrl)) {
    // Says which check refused it: the sentence alone cannot tell a bad body from a video in another bucket.
    console.warn("[api] refused a concept draft", parsed.success
      ? { clipUrl: parsed.data.clipUrl, bucket: JSON.stringify(process.env.GCS_BUCKET ?? null) }
      : { issues: parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`) });
    return apiError("Upload the video again.", 400);
  }
  if (parsed.data.source && !parseConceptLink(parsed.data.source.url)) return apiError("Add the video again.", 400);
  try {
    return apiOk(await startConceptDraft({ ...parsed.data, orgId: admin.orgId, userId: admin.userId }), 202);
  } catch (e) {
    console.error("[api] could not start a concept draft", e);
    return apiError(COULD_NOT_START, 502);
  }
}
