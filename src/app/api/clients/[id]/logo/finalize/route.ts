import { updateClientLogoUrl } from "@/lib/db/clients";
import { LOGO_EXTENSIONS } from "@/lib/clients/constants";
import { apiError, apiOk, withClient } from "@/lib/api/route-helpers";
import { finishWaitingReels } from "@/lib/reels/finish/waiting";
import { publicUrlFor } from "@/lib/storage/gcs";

/** Whether a path is in a folder and stays there once it is an address: fetch would follow a "..", also
 *  one written in code (%2e%2e), out to another file. A leading slash is not in the folder. */
function isInFolder(path: string, folder: string): boolean {
  if (!path.startsWith(folder) || path.includes("\\") || path.split("/").includes("..")) return false;
  return new URL(`https://storage.invalid/${path}`).pathname.startsWith(`/${folder}`);
}

// POST /api/clients/:id/logo/finalize — record a client logo already uploaded
// directly to GCS (via a signed URL) as the client's logo URL.
export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  return withClient(req, params, { need: "edit" }, async (clientId, _client, _caller, orgId) => {
    const body = (await req.json().catch(() => null)) as {
      path?: string;
      filename?: string;
    } | null;
    if (!body?.path || !body.filename) {
      return apiError("path and filename are required.", 400);
    }

    const ext = body.filename.split(".").pop()?.toLowerCase() ?? "";
    if (!LOGO_EXTENSIONS.has(ext)) {
      return apiError(`Unsupported file type '.${ext}'.`, 400);
    }

    // Ensure the uploaded object belongs to this client's logo folder.
    if (!isInFolder(body.path, `clients/${clientId}/logo/`)) {
      return apiError("Upload path does not belong to this client.", 400);
    }

    const logoUrl = publicUrlFor(body.path);
    await updateClientLogoUrl(clientId, logoUrl);
    // Reels that waited for this logo are finished again (D742). The logo is saved whatever happens to them.
    try {
      await finishWaitingReels({ orgId, clientId });
    } catch (e) {
      console.error("[reel-finish] could not finish the reels waiting for a logo", { clientId, error: e instanceof Error ? e.message : e });
    }
    return apiOk({ logoUrl });
  });
}
