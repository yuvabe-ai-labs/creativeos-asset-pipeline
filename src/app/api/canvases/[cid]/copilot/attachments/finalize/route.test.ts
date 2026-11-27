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

vi.mock("@/lib/storage/gcs", () => ({ publicUrlFor: (p: string) => `https://cdn/${p}` }));

import { getCanvasLockHolder } from "@/lib/db/canvas-lock";

const params = Promise.resolve({ cid: "cv1" });
const id = "0b9f1c52-6f3a-4a52-8d3e-0d1b0a1c2d3e";
const path = `clients/cl1/canvases/cv1/copilot/${id}.png`;
const send = async (b: unknown) => {
  const { POST } = await import("./route");
  return POST(new NextRequest("http://localhost/x", { method: "POST", body: JSON.stringify(b) }), { params });
};

describe("POST /api/canvases/[cid]/copilot/attachments/finalize", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getCanvasLockHolder).mockResolvedValue("s1");
  });

  it("returns the picture as an attachment", async () => {
    const res = await send({ sessionId: "s1", id, path, name: "a.png" });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ kind: "image", id, name: "a.png", url: `https://cdn/${path}` });
  });

  it("finds the id in the path when the browser does not send it (uploadViaSignedUrl posts path and filename)", async () => {
    const res = await send({ sessionId: "s1", path, filename: "a.png" });
    expect(res.status).toBe(200);
    expect((await res.json()).id).toBe(id);
  });

  it("refuses a path under another canvas", async () => {
    const other = `clients/cl1/canvases/cv2/copilot/${id}.png`;
    expect((await send({ sessionId: "s1", id, path: other, name: "a.png" })).status).toBe(400);
  });

  it("refuses a path that does not carry the id, or climbs out", async () => {
    expect((await send({ sessionId: "s1", id, path: `clients/cl1/canvases/cv1/copilot/other.png`, name: "a.png" })).status).toBe(400);
    expect((await send({ sessionId: "s1", id, path: `clients/cl1/canvases/cv1/copilot/../${id}.png`, name: "a.png" })).status).toBe(400);
  });

  it("refuses a disallowed or empty extension, a non-uuid id and an extra path segment", async () => {
    const base = "clients/cl1/canvases/cv1/copilot/";
    for (const bad of [`${base}${id}.html`, `${base}${id}.gif`, `${base}${id}.`, `${base}x/${id}.png`]) {
      expect((await send({ sessionId: "s1", id, path: bad, name: "a.png" })).status).toBe(400);
    }
    expect((await send({ sessionId: "s1", id: "not-a-uuid", path: `${base}not-a-uuid.png`, name: "a.png" })).status).toBe(400);
  });

  it("refuses a session that does not hold the canvas", async () => {
    vi.mocked(getCanvasLockHolder).mockResolvedValue("other");
    expect((await send({ sessionId: "s1", id, path, name: "a.png" })).status).toBe(409);
  });
});
