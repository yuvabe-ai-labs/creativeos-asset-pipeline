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
const m = vi.hoisted(() => ({ startProductRead: vi.fn(), isProductPictureUrl: vi.fn(), pageWords: vi.fn() }));
vi.mock("@/lib/products/page/status", () => ({ getProductPageWords: m.pageWords }));
vi.mock("@/lib/products/read/start", () => ({ startProductRead: m.startProductRead, COULD_NOT_START: "Couldn't start filling in the details. Try again." }));
vi.mock("@/lib/storage", () => ({ isProductPictureUrl: m.isProductPictureUrl }));

import { POST } from "./route";

const params = Promise.resolve({ id: "client-1" });
const pic = (n: number) => `https://storage.example/products/client-1/${n}.jpg`;
const req = (body: unknown) => new Request("http://test/api/clients/client-1/products/readings", { method: "POST", body: JSON.stringify(body) });

beforeEach(() => {
  for (const fn of Object.values(m)) fn.mockReset();
  m.isProductPictureUrl.mockReturnValue(true);
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("POST /api/clients/[id]/products/readings", () => {
  it("refuses pictures that are not this brand's uploads, none, or more than 12", async () => {
    const bad: unknown[] = [{ pictures: [] }, { pictures: Array.from({ length: 13 }, (_, i) => pic(i)) }, { nope: 1 }, null];
    for (const body of bad) {
      const res = await POST(req(body), { params });
      expect(res.status).toBe(400);
      expect((await res.json()).error).toBe("Add the pictures again.");
    }
    m.isProductPictureUrl.mockImplementation((u: string) => u === pic(1));
    const res = await POST(req({ pictures: [pic(1), "https://elsewhere.example/x.jpg"] }), { params });
    expect(res.status).toBe(400);
    expect(m.isProductPictureUrl).toHaveBeenCalledWith("https://elsewhere.example/x.jpg", "client-1");
    expect(m.startProductRead).not.toHaveBeenCalled();
  });
  it("starts a reading and answers 202 with its id", async () => {
    m.startProductRead.mockResolvedValue({ jobId: "j1" });
    const res = await POST(req({ pictures: [pic(1), pic(2)] }), { params });
    expect(res.status).toBe(202);
    expect(await res.json()).toEqual({ jobId: "j1" });
    expect(m.startProductRead).toHaveBeenCalledWith({ clientId: "client-1", orgId: "org-1", userId: "user-1", pictures: [pic(1), pic(2)], pageJobId: null });
    expect(m.pageWords).not.toHaveBeenCalled();
  });
  const PAGE_JOB = "33333333-3333-4333-8333-333333333333";
  it("starts with a page this brand read", async () => {
    m.startProductRead.mockResolvedValue({ jobId: "j1" });
    m.pageWords.mockResolvedValue("the page's words");
    const res = await POST(req({ pictures: [pic(1)], pageJobId: PAGE_JOB }), { params });
    expect(res.status).toBe(202);
    expect(m.pageWords).toHaveBeenCalledWith(PAGE_JOB, "client-1");
    expect(m.startProductRead).toHaveBeenCalledWith({ clientId: "client-1", orgId: "org-1", userId: "user-1", pictures: [pic(1)], pageJobId: PAGE_JOB });
  });
  it("refuses a page that is not this brand's, is not finished, or is not an id, and starts nothing", async () => {
    m.pageWords.mockResolvedValue(null);
    const res = await POST(req({ pictures: [pic(1)], pageJobId: PAGE_JOB }), { params });
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("Press Get pictures again.");
    expect((await POST(req({ pictures: [pic(1)], pageJobId: "nope" }), { params })).status).toBe(400);
    expect(m.startProductRead).not.toHaveBeenCalled();
  });
  it("answers 502 with a sentence when the task can't be started", async () => {
    m.startProductRead.mockRejectedValue(new Error("anything"));
    const res = await POST(req({ pictures: [pic(1)] }), { params });
    expect(res.status).toBe(502);
    expect((await res.json()).error).toBe("Couldn't start filling in the details. Try again.");
  });
});
