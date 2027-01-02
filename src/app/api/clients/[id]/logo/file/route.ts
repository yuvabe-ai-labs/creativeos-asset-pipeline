import path from "node:path";
import { NextResponse } from "next/server";
import { apiError, withClient } from "@/lib/api/route-helpers";
import { LOGO_MAX_BYTES, usableLogo } from "@/lib/reels/finish/logo";

// GET /api/clients/:id/logo/file → the brand's logo, its bytes served from this origin (D742).
// The board's preview draws the logo on a canvas and reads its pixels back (a pale logo gets a dark
// plate), which a browser allows only for a picture of the page's own origin: so never a redirect to
// storage. Only the address kept on the brand is fetched, nothing the request names, and a redirect
// is not followed, so this cannot be pointed at another host. `v` in the address only tells one logo from the next.
// What is served is what the finished reel can draw: the worker's own check (usableLogo) judges the bytes.

const LOGO_FILE_FAILED = "Could not load the logo.";
const FETCH_TIMEOUT_MS = 10_000;
/** The type of each logo extension (LOGO_EXTENSIONS). The only types this route answers with: the one storage
 *  keeps was chosen by whoever uploaded the file, and could make this a web page of the app's own. */
const TYPE_OF: Record<string, string> = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", svg: "image/svg+xml" };

async function readLogo(url: string): Promise<{ body: ArrayBuffer; type: string }> {
  const res = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
  if (!res.ok) throw new Error(`the logo answered ${res.status}`);
  // What it says first, so a huge file is not downloaded; then what it holds, since it may not say.
  if (Number(res.headers.get("content-length")) > LOGO_MAX_BYTES) throw new Error("the logo is too big");
  const body = await res.arrayBuffer();
  if (body.byteLength > LOGO_MAX_BYTES) throw new Error("the logo is too big");
  const ext = path.posix.extname(new URL(url).pathname).slice(1).toLowerCase();
  if (!Object.hasOwn(TYPE_OF, ext) || !usableLogo(new Uint8Array(body), ext)) throw new Error(`the logo is not a picture the page can draw (.${ext || "no extension"}, ${body.byteLength} bytes)`);
  return { body, type: TYPE_OF[ext] };
}

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return withClient(req, params, { need: "view" }, async (clientId, client) => {
    if (!client.logo_url) return apiError("Not found", 404);
    try {
      const { body, type } = await readLogo(client.logo_url);
      return new NextResponse(body, {
        status: 200,
        headers: {
          "Content-Type": type,
          "Cache-Control": "private, max-age=300",
          // A file may hold a script (an SVG can), and this is the app's own origin: opened by itself, it runs nothing.
          "X-Content-Type-Options": "nosniff",
          "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox",
        },
      });
    } catch (e) {
      // The raw reason is for the log. The preview shows the brand's name instead.
      console.error("[client-logo] could not read the logo", { clientId, error: e instanceof Error ? e.message : e });
      return apiError(LOGO_FILE_FAILED, 502);
    }
  });
}
