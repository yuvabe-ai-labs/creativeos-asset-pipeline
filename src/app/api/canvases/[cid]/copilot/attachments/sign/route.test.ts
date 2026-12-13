import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/dal", () => ({
  resolveCallerContext: vi.fn(async () => ({ userId: "u1", orgId: "org-1", email: "a@b.c" })),
  resolveOrgId: vi.fn(async () => "org-1"),
}));
vi.mock("@/lib/auth/impersonation", () => ({ resolveImpersonationState: vi.fn(async () => ({ isImpersonating: false })) }));
vi.mock("@/lib/db/impersonation-audit", () => ({ logImpersonationEvent: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({
  createServerSupabase: () => ({
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { id: "cv1", client_id: "cl1", source_script_id: null, clients: { org_id: "org-1" } }, error: null }) }) }) }),
  }),
}));
vi.mock("@/lib/db/canvas-lock", () => ({ getCanvasLockHolder: vi.fn() }));

vi.mock("@/lib/storage", () => ({
  signCanvasCopilotImage: vi.fn(async (a: { clientId: string; canvasId: string; id: string }) => ({
    signedUrl: "https://gcs/signed",
    path: `clients/${a.clientId}/canvases/${a.canvasId}/copilot/${a.id}.png`,
    url: "https://cdn/x.png",
  })),
}));

import { getCanvasLockHolder } from "@/lib/db/canvas-lock";
import { signCanvasCopilotImage } from "@/lib/storage";

const params = Promise.resolve({ cid: "cv1" });
const ok = { sessionId: "s1", filename: "a.png", contentType: "image/png", size: 1000 };
const send = async (b: unknown) => {
  const { POST } = await import("./route");
  return POST(new NextRequest("http://localhost/x", { method: "POST", body: JSON.stringify(b) }), { params });
};

describe("POST /api/canvases/[cid]/copilot/attachments/sign", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getCanvasLockHolder).mockResolvedValue("s1");
  });

  it("signs a picture under the canvas and returns the id with the address", async () => {
    const res = await send(ok);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.signedUrl).toBe("https://gcs/signed");
    expect(body.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(body.path).toBe(`clients/cl1/canvases/cv1/copilot/${body.id}.png`);
    expect(signCanvasCopilotImage).toHaveBeenCalledWith({ clientId: "cl1", canvasId: "cv1", id: body.id, ext: "png", contentType: "image/png" });
  });

  it("refuses a gif", async () => {
    expect((await send({ ...ok, filename: "a.gif", contentType: "image/gif" })).status).toBe(400);
    expect(signCanvasCopilotImage).not.toHaveBeenCalled();
  });

  it("refuses a .png sent as text/html, and a jpeg under the wrong type", async () => {
    expect((await send({ ...ok, contentType: "text/html" })).status).toBe(400);
    expect((await send({ ...ok, filename: "a.jpg", contentType: "image/png" })).status).toBe(400);
    expect(signCanvasCopilotImage).not.toHaveBeenCalled();
  });

  it("signs a .jpeg as image/jpeg", async () => {
    expect((await send({ ...ok, filename: "a.jpeg", contentType: "image/jpeg" })).status).toBe(200);
  });

  it("refuses an 11 MB picture", async () => {
    const res = await send({ ...ok, size: 11 * 1024 * 1024 });
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("PNG, JPG or WebP up to 10 MB");
    expect(signCanvasCopilotImage).not.toHaveBeenCalled();
  });

  it("refuses a session that does not hold the canvas", async () => {
    vi.mocked(getCanvasLockHolder).mockResolvedValue("other");
    expect((await send(ok)).status).toBe(409);
    expect(signCanvasCopilotImage).not.toHaveBeenCalled();
  });
});
