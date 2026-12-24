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
const m = vi.hoisted(() => ({ getProductPageStatus: vi.fn() }));
vi.mock("@/lib/products/page/status", () => ({ getProductPageStatus: m.getProductPageStatus }));

import { GET } from "./route";

const JOB = "7b0f7f0e-3c1a-4f7e-9d55-0c2d9a1b2c3d";
const get = (jobId = JOB) => GET(new Request(`http://test/api/clients/client-1/products/pages/${jobId}`), { params: Promise.resolve({ id: "client-1", jobId }) });

beforeEach(() => {
  m.getProductPageStatus.mockReset();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("GET /api/clients/[id]/products/pages/[jobId]", () => {
  it("gives the page read's status, asking for it by this brand", async () => {
    const status = { status: "succeeded", phase: "Pictures ready", error: null, url: "https://shop.example/p", pictures: [{ url: "https://s/a.jpg", gallery: true }], hasWords: true };
    m.getProductPageStatus.mockResolvedValue(status);
    const res = await get();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(status);
    expect(m.getProductPageStatus).toHaveBeenCalledWith(JOB, "client-1");
  });
  it("answers 404 for another brand's page read", async () => {
    m.getProductPageStatus.mockResolvedValue(null);
    expect((await get()).status).toBe(404);
  });
  it("answers 404 for an id that is not one, without asking the database", async () => {
    expect((await get("nope")).status).toBe(404);
    expect(m.getProductPageStatus).not.toHaveBeenCalled();
  });
  it("answers 500 with a sentence when the status can't be read", async () => {
    m.getProductPageStatus.mockRejectedValue({ code: "PGRST301" }) // a database error is a plain object;
    const res = await get();
    expect(res.status).toBe(500);
    expect((await res.json()).error).toBe("Could not check on the page.");
  });
});
