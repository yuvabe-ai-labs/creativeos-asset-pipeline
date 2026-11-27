import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/dal", () => ({
  resolveCallerContext: vi.fn(async () => ({ userId: "u1", orgId: "org-1" })),
  resolveOrgId: vi.fn(async () => "org-1"),
}));
vi.mock("@/lib/auth/impersonation", () => ({ resolveImpersonationState: vi.fn(async () => ({ isImpersonating: false })) }));
vi.mock("@/lib/db/impersonation-audit", () => ({ logImpersonationEvent: vi.fn() }));
vi.mock("@/lib/db/clients", () => ({ getClientById: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({
  createServerSupabase: () => ({
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { id: "cv1", client_id: "cl1", source_script_id: "sc1", clients: { org_id: "org-1" } }, error: null }) }) }) }),
  }),
}));
vi.mock("@/lib/db/canvas-copilot-messages", () => ({ listCanvasMessages: vi.fn() }));
vi.mock("@/lib/db/scripts", () => ({ getScript: vi.fn() }));

import { getClientById } from "@/lib/db/clients";
import { listCanvasMessages } from "@/lib/db/canvas-copilot-messages";
import { getScript } from "@/lib/db/scripts";

const params = Promise.resolve({ cid: "cv1" });
const read = async () => {
  const { GET } = await import("./route");
  const res = await GET(new NextRequest("http://localhost/api/canvases/cv1/copilot/thread"), { params });
  return { status: res.status, body: await res.json() };
};

describe("GET /api/canvases/[cid]/copilot/thread", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getClientById).mockResolvedValue({ id: "cl1", slug: "acme" } as never);
    vi.mocked(getScript).mockResolvedValue({ id: "sc1", doc: { header: { title: "Chai at dawn" } } } as never);
  });

  it("shows the opening, naming the script, while the thread is empty", async () => {
    vi.mocked(listCanvasMessages).mockResolvedValue([]);
    const { status, body } = await read();
    expect(status).toBe(200);
    expect(body.messages).toEqual([]);
    expect(body.opening).toContain("[“Chai at dawn”](/clients/acme/scripts/sc1)");
  });

  it("has no opening once the thread has messages, and reads nothing else", async () => {
    vi.mocked(listCanvasMessages).mockResolvedValue([{ id: "m1", role: "assistant", content: "Hi", card: null, attachments: [], suggestions: [], createdAt: "" }]);
    const { body } = await read();
    expect(body.opening).toBeNull();
    expect(body.messages).toHaveLength(1);
    expect(getScript).not.toHaveBeenCalled();
  });
});
