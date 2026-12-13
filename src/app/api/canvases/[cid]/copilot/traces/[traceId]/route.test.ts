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

const get = async (traceId: string) => {
  const { GET } = await import("./route");
  return GET(new NextRequest("http://localhost/x"), { params: Promise.resolve({ cid: "cv1", traceId }) });
};

describe("GET /api/canvases/[cid]/copilot/traces/[traceId]", () => {
  beforeEach(() => vi.clearAllMocks());

  it("returns one trace of this canvas, passing the canvas scope", async () => {
    vi.mocked(getTurnTrace).mockResolvedValue({ ...line, trace: { reply: "ok" } as never });
    const res = await get(T1);
    expect(res.status).toBe(200);
    expect((await res.json()).trace).toEqual({ reply: "ok" });
    expect(getTurnTrace).toHaveBeenCalledWith("cl1", T1, "cv1");
  });

  it("reads as gone when the trace is not on this canvas", async () => {
    vi.mocked(getTurnTrace).mockResolvedValue(null);
    const res = await get(T1);
    expect(res.status).toBe(404);
    expect((await res.json()).error).toBe("That trace is gone.");
  });

  it("refuses a trace id that is not a uuid, without reading", async () => {
    expect((await get("nope")).status).toBe(400);
    expect(getTurnTrace).not.toHaveBeenCalled();
  });
});
