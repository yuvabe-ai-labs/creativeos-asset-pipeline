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
vi.mock("@/lib/db/copilot-traces", () => ({ listTurnLines: vi.fn(), getTurnTrace: vi.fn() }));
import { getTurnTrace, listTurnLines } from "@/lib/db/copilot-traces";
const T1 = "0b7d7a0e-6a4f-4c0e-9a55-1f1f8f3a2c55";
const line = { id: T1, messageId: null, createdAt: "2026-11-19T10:00:00Z", sentText: "hi", tools: [], marks: [], durationMs: 900 };

describe("GET /api/canvases/[cid]/copilot/traces", () => {
  beforeEach(() => vi.clearAllMocks());

  it("lists this canvas's lines from the last 30 days, scoped to the canvas", async () => {
    vi.mocked(listTurnLines).mockResolvedValue([line]);
    const { GET } = await import("./route");
    const res = await GET(new NextRequest("http://localhost/x"), { params: Promise.resolve({ cid: "cv1" }) });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ lines: [line] });
    const [clientId, since, limit, canvasId] = vi.mocked(listTurnLines).mock.calls[0];
    expect(clientId).toBe("cl1");
    expect(canvasId).toBe("cv1");
    expect(limit).toBe(50);
    const days = (Date.now() - Date.parse(since)) / 86_400_000;
    expect(days).toBeGreaterThan(29.99);
    expect(days).toBeLessThan(30.01);
  });
});
