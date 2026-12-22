import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/dal", () => ({
  resolveCallerContext: vi.fn(async () => ({ userId: "user-1", platformRole: "member", orgId: "org-1", mustChangePassword: false })),
  resolveOrgId: vi.fn(async () => "org-1"),
}));
vi.mock("@/lib/auth/impersonation", () => ({ resolveImpersonationState: vi.fn(async () => ({ isImpersonating: false })) }));
vi.mock("@/lib/db/impersonation-audit", () => ({ logImpersonationEvent: vi.fn(async () => undefined) }));
vi.mock("@/lib/db/clients", () => ({ getClientById: vi.fn(async () => ({ id: "client-1", name: "Acme", org_id: "org-1" })) }));

const m = vi.hoisted(() => ({ signProductPicture: vi.fn() }));
vi.mock("@/lib/storage", () => ({ signProductPicture: m.signProductPicture }));

import { POST } from "./route";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const params = Promise.resolve({ id: "client-1" });
const call = (body: unknown) =>
  POST(new NextRequest("http://localhost/api/clients/client-1/products/pictures/sign", { method: "POST", body: JSON.stringify(body) }), { params });

beforeEach(() => {
  vi.clearAllMocks();
  m.signProductPicture.mockResolvedValue({ signedUrl: "https://put.example", path: "clients/client-1/products/x.jpg", url: "https://storage.example/x.jpg" });
});

describe("POST /api/clients/[id]/products/pictures/sign", () => {
  it("signs a picture for this brand, with an id made on the server", async () => {
    const res = await call({ filename: "Cream.JPG", contentType: "image/jpeg", size: 2_000_000 });
    expect(res.status).toBe(200);
    expect(m.signProductPicture).toHaveBeenCalledWith({ clientId: "client-1", id: expect.stringMatching(UUID), ext: "jpg", contentType: "image/jpeg" });
    expect(await res.json()).toEqual({ signedUrl: "https://put.example", path: "clients/client-1/products/x.jpg", url: "https://storage.example/x.jpg" });
  });
  it("signs the type the extension names, not the one the browser claims", async () => {
    const res = await call({ filename: "logo.jpg", contentType: "image/svg+xml", size: 10 });
    expect(res.status).toBe(200);
    expect(m.signProductPicture).toHaveBeenCalledWith(expect.objectContaining({ ext: "jpg", contentType: "image/jpeg" }));
    await call({ filename: "a.jpeg", contentType: "image/png", size: 10 });
    expect(m.signProductPicture).toHaveBeenLastCalledWith(expect.objectContaining({ ext: "jpeg", contentType: "image/jpeg" }));
  });
  it("refuses a file that is not a picture, or is over 10 MB", async () => {
    const gif = await call({ filename: "a.gif", contentType: "image/gif", size: 10 });
    expect(gif.status).toBe(400);
    expect((await gif.json()).error).toBe("Use a jpg, png, webp or avif picture.");
    expect((await call({ filename: "a.jpg", contentType: "video/mp4", size: 10 })).status).toBe(400);
    const big = await call({ filename: "a.png", contentType: "image/png", size: 11 * 1024 * 1024 });
    expect(big.status).toBe(400);
    expect((await big.json()).error).toBe("Pictures can be up to 10 MB.");
    expect(m.signProductPicture).not.toHaveBeenCalled();
  });
});
