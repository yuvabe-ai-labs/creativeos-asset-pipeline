import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/storage", () => ({
  isOwnStoredUrl: (url: string) => url.startsWith("https://storage.googleapis.com/b/"),
  uploadProductPicture: vi.fn(),
}));

import { ClipRefused } from "../refused";
import { PICTURE_NOT_READY, sendablePictures } from "../sendable";

const CLIENT = "client-1";
const AVIF = "https://storage.googleapis.com/b/clients/client-1/products/pictures/11111111-1111-4111-8111-111111111111.avif";
const JPG = "https://storage.googleapis.com/b/clients/client-1/products/pictures/22222222-2222-4222-8222-222222222222.jpg";
const ELSEWHERE = "https://shop.example/picture.avif";

const deps = (over: { ok?: boolean } = {}) => {
  const fetchImpl = vi.fn(async () => new Response(over.ok === false ? null : new Uint8Array([1, 2, 3]), { status: over.ok === false ? 404 : 200 }));
  const toJpeg = vi.fn(async () => Buffer.from("jpeg"));
  const upload = vi.fn(async (a: { id: string; ext: string }) => `https://storage.googleapis.com/b/copy/${a.id}.${a.ext}`);
  return { fetchImpl: fetchImpl as unknown as typeof fetch, toJpeg, upload: upload as never, spies: { fetchImpl, toJpeg, upload } };
};

describe("sendablePictures", () => {
  it("sends an avif picture as a jpg copy, and leaves every other picture and the order alone", async () => {
    const d = deps();
    const out = await sendablePictures([JPG, AVIF, ELSEWHERE], CLIENT, d);
    expect(out[0]).toBe(JPG);
    expect(out[1]).toMatch(/^https:\/\/storage\.googleapis\.com\/b\/copy\/[0-9a-f-]{36}\.jpg$/);
    expect(out[2]).toBe(ELSEWHERE);
    expect(d.spies.fetchImpl).toHaveBeenCalledTimes(1);
    expect(d.spies.upload).toHaveBeenCalledWith(expect.objectContaining({ clientId: CLIENT, ext: "jpg", contentType: "image/jpeg" }));
  });

  it("writes the same copy for the same picture, so a second press adds no file", async () => {
    const a = await sendablePictures([AVIF], CLIENT, deps());
    const b = await sendablePictures([AVIF], CLIENT, deps());
    expect(a).toEqual(b);
  });

  it("reads nothing when no picture is avif", async () => {
    const d = deps();
    expect(await sendablePictures([JPG], CLIENT, d)).toEqual([JPG]);
    expect(d.spies.fetchImpl).not.toHaveBeenCalled();
  });

  it("refuses the press with a sentence when a copy can't be made", async () => {
    const e = await sendablePictures([AVIF], CLIENT, deps({ ok: false })).then(() => null, (err: unknown) => err);
    expect(e).toBeInstanceOf(ClipRefused);
    expect((e as ClipRefused).message).toBe(PICTURE_NOT_READY);
  });
});
