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
vi.mock("@/lib/db/canvas-copilot-messages", () => ({ clearCanvasMessages: vi.fn() }));

import { getCanvasLockHolder } from "@/lib/db/canvas-lock";
import { clearCanvasMessages } from "@/lib/db/canvas-copilot-messages";

const params = Promise.resolve({ cid: "cv1" });
const send = async (b: unknown) => {
  const { POST } = await import("./route");
  return POST(new NextRequest("http://localhost/x", { method: "POST", body: JSON.stringify(b) }), { params });
};

describe("POST /api/canvases/[cid]/copilot/clear", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getCanvasLockHolder).mockResolvedValue("s1");
    vi.mocked(clearCanvasMessages).mockResolvedValue(undefined);
  });

  it("refuses a session that does not hold the canvas, and clears nothing", async () => {
    vi.mocked(getCanvasLockHolder).mockResolvedValue("other");
    expect((await send({ sessionId: "s1" })).status).toBe(409);
    expect(clearCanvasMessages).not.toHaveBeenCalled();
  });

  it("clears the canvas's thread once and answers with an empty thread", async () => {
    const res = await send({ sessionId: "s1" });
    expect(res.status).toBe(200);
    expect(clearCanvasMessages).toHaveBeenCalledExactlyOnceWith("cv1");
    expect(await res.json()).toEqual({ messages: [] });
  });

  it("refuses a body without a session, without clearing", async () => {
    expect((await send({})).status).toBe(400);
    expect(clearCanvasMessages).not.toHaveBeenCalled();
  });

  it("answers 500 when the clear fails, never an empty thread", async () => {
    vi.mocked(clearCanvasMessages).mockRejectedValue(new Error("boom"));
    expect((await send({ sessionId: "s1" })).status).toBe(500);
  });
});
