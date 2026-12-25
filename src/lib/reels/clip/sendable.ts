import "server-only";
import { createHash } from "node:crypto";
import { isOwnStoredUrl, uploadProductPicture } from "@/lib/storage";
import { contentTypeForExt } from "@/lib/storage/paths";
import { logClip } from "./log";
import { ClipRefused } from "./refused";

// Product pictures are kept in the format the shop's page served, and that is often avif. The video
// models do not take avif (Seedance answers "invalid image format … mov,mp4,m4a,3gp,3g2,mj2": avif
// sits in the same container as mp4). So a picture in avif is sent as a jpg copy instead. The reel
// and the product keep their own picture; only what the model is sent changes.

export const PICTURE_NOT_READY = "A product picture couldn't be prepared for the clip. Try again, or untick it.";

const NOT_TAKEN = /\.avif(?:$|[?#])/i;
const FETCH_TIMEOUT_MS = 15_000;

type Deps = {
  fetchImpl?: typeof fetch;
  toJpeg?: (bytes: Buffer) => Promise<Buffer>;
  upload?: typeof uploadProductPicture;
};

async function jpegWithSharp(bytes: Buffer): Promise<Buffer> {
  const sharp = (await import("sharp")).default;
  // White behind anything see-through: jpg has no transparency, and black would be the default.
  return sharp(bytes).rotate().flatten({ background: "#ffffff" }).jpeg({ quality: 92 }).toBuffer();
}

/** The copy's file name, always the same for the same picture, so pressing Make it again writes
 *  over the copy instead of adding another. Shaped like the ids product pictures are stored under. */
function copyId(url: string): string {
  const h = createHash("sha256").update(url).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20, 32)}`;
}

/** `urls` as the video model can take them, in the same order. Only a picture this app stores is
 *  read here; any other address goes through as it is. Throws ClipRefused when a copy can't be made. */
export async function sendablePictures(urls: readonly string[], clientId: string, deps: Deps = {}): Promise<string[]> {
  const fetchImpl = deps.fetchImpl ?? fetch;
  const toJpeg = deps.toJpeg ?? jpegWithSharp;
  const upload = deps.upload ?? uploadProductPicture;
  return Promise.all(urls.map(async (url) => {
    if (!NOT_TAKEN.test(url) || !isOwnStoredUrl(url)) return url;
    try {
      const res = await fetchImpl(url, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
      if (!res.ok) throw new Error(`The picture answered ${res.status}.`);
      const body = await toJpeg(Buffer.from(await res.arrayBuffer()));
      const copy = await upload({ clientId, id: copyId(url), ext: "jpg", body, contentType: contentTypeForExt("jpg") });
      logClip("an avif picture was sent as a jpg copy", { bytes: body.length });
      return copy;
    } catch (e) {
      console.error("[reel-clip] a picture could not be made into a jpg", { error: e instanceof Error ? e.message : e });
      throw new ClipRefused(PICTURE_NOT_READY, 502);
    }
  }));
}
