import { apiOk, withAccess, withTryCatch } from "@/lib/api/route-helpers";
import { listReelRows } from "@/lib/db/reels";
import { clientIdsWith } from "@/lib/permissions/check";
import { accessOf } from "@/lib/permissions/server";

// GET /api/reels → { reels }
// The Reels list across brands, for the home page: only the brands the caller is on.

export async function GET(req: Request) {
  return withAccess(req, { need: "view" }, (caller, orgId) =>
    withTryCatch("Could not load the reels.", async () =>
      apiOk({ reels: await listReelRows({ clientIds: clientIdsWith(accessOf(caller), orgId, "view"), orgId, userId: caller.userId }) }),
    ),
  );
}
