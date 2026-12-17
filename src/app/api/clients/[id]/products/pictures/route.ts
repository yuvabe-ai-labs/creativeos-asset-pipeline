import * as z from "zod";
import { apiError, apiOk, withClient, withTryCatch } from "@/lib/api/route-helpers";
import { publicUrlFor } from "@/lib/storage";
import { isProductPicturePath } from "@/lib/storage/paths";

type Ctx = { params: Promise<{ id: string }> };

// POST /api/clients/:id/products/pictures { path } → { url }
// The last hop of a picture's upload. Nothing is stored here: a picture belongs to a product only
// when the product is saved. The URL is built on the server from a path this app could have signed
// for this brand, so the browser cannot hand back a file from anywhere else.

const Body = z.object({ path: z.string() });

export async function POST(req: Request, { params }: Ctx) {
  return withClient(req, params, { need: "edit" }, (clientId) =>
    withTryCatch("Could not finish the upload. Try again.", async () => {
      const parsed = Body.safeParse(await req.json().catch(() => null));
      if (!parsed.success || !isProductPicturePath(parsed.data.path, clientId)) return apiError("Upload the picture again.", 400);
      return apiOk({ url: publicUrlFor(parsed.data.path) });
    }),
  );
}
