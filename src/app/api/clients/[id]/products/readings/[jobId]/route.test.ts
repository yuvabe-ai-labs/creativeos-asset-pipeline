import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/dal", () => ({
  resolveCallerContext: vi.fn(async () => ({ userId: "user-1", orgId: "org-1" })),
  resolveCallerContextOrNull: vi.fn(async () => ({ userId: "user-1" })),
  resolveOrgId: vi.fn(async () => "org-1"),
}));
vi.mock("@/lib/auth/impersonation", () => ({ resolveImpersonationState: vi.fn(async () => ({ isImpersonating: false })) }));
vi.mock("@/lib/db/impersonation-audit", () => ({ logImpersonationEvent: vi.fn(async () => undefined) }));
vi.mock("@/lib/db/clients", () => ({ getClientById: vi.fn(async () => ({ id: "client-1", org_id: "org-1", slug: "acme", name: "Acme" })) }));
const m = vi.hoisted(() => ({ getProductReadStatus: vi.fn() }));
vi.mock("@/lib/products/read/status", () => ({ getProductReadStatus: m.getProductReadStatus }));

import { getClientById } from "@/lib/db/clients";
import { GET } from "./route";

const params = Promise.resolve({ id: "client-1", jobId: "j1" });
const get = () => GET(new Request("http://test/api/clients/client-1/products/readings/j1"), { params });

beforeEach(() => {
  m.getProductReadStatus.mockReset();
  vi.mocked(getClientById).mockResolvedValue({ id: "client-1", org_id: "org-1" } as never);
});

describe("GET /api/clients/[id]/products/readings/[jobId]", () => {
  it("gives the reading's status, asking for it by this brand", async () => {
    const status = { status: "running", phase: "Looking at the pictures…", error: null, read: null, pictures: [] };
    m.getProductReadStatus.mockResolvedValue(status);
    const res = await get();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(status);
    expect(m.getProductReadStatus).toHaveBeenCalledWith("j1", "client-1");
  });
  it("answers 404 for a reading that belongs to another brand or is another kind of job", async () => {
    m.getProductReadStatus.mockResolvedValue(null);
    expect((await get()).status).toBe(404);
  });
  it("answers 404 for another org's client", async () => {
    vi.mocked(getClientById).mockResolvedValue({ id: "client-1", org_id: "org-2" } as never);
    expect((await get()).status).toBe(404);
    expect(m.getProductReadStatus).not.toHaveBeenCalled();
  });
});
