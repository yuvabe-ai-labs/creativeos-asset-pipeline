import { randomUUID } from "node:crypto";
import * as z from "zod";
import { apiError, apiOk, withClient, withTryCatch } from "@/lib/api/route-helpers";
import { signProductPicture } from "@/lib/storage";
import { contentTypeForExt } from "@/lib/storage/paths";
import { PRODUCT_PICTURE_EXTENSIONS, PRODUCT_PICTURE_MAX_LABEL, PRODUCT_PICTURE_MAX_SIZE } from "@/lib/products/constants";

type Ctx = { params: Promise<{ id: string }> };

// POST /api/clients/:id/products/pictures/sign { filename, contentType, size } → { signedUrl, path, url }
// Authorizes the browser to PUT one product picture straight to storage; the bytes never pass
// through this route. The file's id is made here, never taken from the browser.

const Body = z.object({ filename: z.string().min(1), contentType: z.string(), size: z.number().positive() });
const NOT_A_PICTURE = "Use a jpg, png or webp picture.";

export async function POST(req: Request, { params }: Ctx) {
  return withClient(req, params, { need: "edit" }, (clientId) =>
    withTryCatch("Could not start the upload. Try again.", async () => {
      const parsed = Body.safeParse(await req.json().catch(() => null));
      if (!parsed.success) return apiError(NOT_A_PICTURE, 400);
      const { filename, contentType, size } = parsed.data;
      const ext = filename.split(".").pop()?.toLowerCase() ?? "";
      if (!(PRODUCT_PICTURE_EXTENSIONS as readonly string[]).includes(ext) || !contentType.startsWith("image/")) return apiError(NOT_A_PICTURE, 400);
      if (size > PRODUCT_PICTURE_MAX_SIZE) return apiError(`Pictures can be up to ${PRODUCT_PICTURE_MAX_LABEL}.`, 400);
      // Signed with the type the extension names, never the browser's claim; the client sends the same one.
      return apiOk(await signProductPicture({ clientId, id: randomUUID(), ext, contentType: contentTypeForExt(ext) }));
    }),
  );
}
